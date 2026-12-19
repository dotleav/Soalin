package com.dotleav.soalin

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.io.FileInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * Mengecek APK terbaru dari GitHub Releases (menggunakan BuildConfig.UPDATE_BASE_URL).
 * Jika UPDATE_BASE_URL kosong, pengecekan update dilewati otomatis.
 * Dicek paling sering sekali per 6 jam; gagal diam-diam kalau offline.
 */
object UpdateChecker {
    const val ACTION_DOWNLOAD = "com.dotleav.soalin.UPDATE_DOWNLOAD"
    const val ACTION_LATER = "com.dotleav.soalin.UPDATE_LATER"

    private val BASE: String
        get() = BuildConfig.UPDATE_BASE_URL.let { if (it.isNotEmpty() && !it.endsWith("/")) "$it/" else it }
    private val META_URL: String get() = BASE + "output-metadata.json"
    private val APK_URL: String get() = BASE + "app-release.apk"
    private val SHA_URL: String get() = BASE + "app-release.apk.sha256"
    private val SHA_REGEX = Regex("[0-9a-f]{64}")
    private const val CHANNEL_ID = "soalin_update"
    private const val NOTIF_ID = 4100
    private const val PREFS = "soalin_update"
    private const val WORK_NAME = "soalin_update_6h"
    private const val FCM_TOPIC = "soalin_updates"
    private const val INTERVAL_MS = 6L * 60 * 60 * 1000

    private val worker = Executors.newSingleThreadExecutor()

    /** Dipanggil dari MainActivity.onCreate. */
    fun check(activity: Activity, ask: (String) -> Unit) {
        if (BASE.isBlank()) return
        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val last = prefs.getLong("last_check", 0L)
        if (System.currentTimeMillis() - last < INTERVAL_MS) {
            notifyIfPending(activity, ask)
            return
        }
        worker.execute {
            try {
                val remote = fetchRemote()
                val sha = fetchSha()
                prefs.edit()
                    .putLong("last_check", System.currentTimeMillis())
                    .putInt("remote_code", remote.first)
                    .putString("remote_name", remote.second)
                    .putString("remote_sha", sha)
                    .apply()
            } catch (e: Exception) {
                return@execute // offline atau endpoint tidak bisa diakses: coba lagi nanti
            }
            activity.runOnUiThread { notifyIfPending(activity, ask) }
        }
    }

    /**
     * Dipanggil dari UpdateWorker (tiap 6 jam) dan SoalinMessagingService (saat release baru dipublish).
     * Selalu mengecek remote tanpa menunggu interval 6 jam, lalu mengirim notifikasi jika ada versi baru.
     */
    fun checkNow(ctx: Context): Boolean {
        if (BASE.isBlank()) return true
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return try {
            val remote = fetchRemote()
            val sha = fetchSha()
            prefs.edit()
                .putLong("last_check", System.currentTimeMillis())
                .putInt("remote_code", remote.first)
                .putString("remote_name", remote.second)
                .putString("remote_sha", sha)
                .apply()
            if (remote.first > BuildConfig.VERSION_CODE) {
                if (Build.VERSION.SDK_INT < 33 || granted(ctx, Manifest.permission.POST_NOTIFICATIONS)) {
                    post(ctx, remote.second)
                }
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    /** Jadwalkan pengecekan latar belakang setiap 6 jam via WorkManager. */
    fun schedulePeriodicCheck(ctx: Context) {
        if (BASE.isBlank()) return
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = PeriodicWorkRequestBuilder<UpdateWorker>(6, TimeUnit.HOURS)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
            WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            req
        )
    }

    /** Berlangganan topik FCM untuk notifikasi instan setiap ada release baru. */
    fun subscribeToUpdatesTopic(ctx: Context) {
        if (BASE.isBlank()) return
        try {
            if (FirebaseApp.getApps(ctx).isNotEmpty()) {
                FirebaseMessaging.getInstance().subscribeToTopic(FCM_TOPIC)
            }
        } catch (_: Exception) {
            // Dilewati jika google-services.json belum dipasang.
        }
    }

    private fun fetchRemote(): Pair<Int, String> {
        val conn = URL(META_URL).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            if (conn.responseCode != 200) throw IllegalStateException("HTTP ${conn.responseCode}")
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val el = JSONObject(body).getJSONArray("elements").getJSONObject(0)
            return Pair(el.getInt("versionCode"), el.getString("versionName"))
        } finally {
            conn.disconnect()
        }
    }

    /** Ambil checksum SHA-256 APK (format sha256sum: "<hash>  <nama file>"). */
    private fun fetchSha(): String {
        val conn = URL(SHA_URL).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            if (conn.responseCode != 200) throw IllegalStateException("HTTP ${conn.responseCode}")
            val line = conn.inputStream.bufferedReader().use { it.readLine() } ?: ""
            return line.trim().split(Regex("\\s+"))[0].lowercase()
        } finally {
            conn.disconnect()
        }
    }

    fun notifyIfPending(activity: Activity, ask: (String) -> Unit) {
        if (BASE.isBlank()) return
        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val remoteCode = prefs.getInt("remote_code", 0)
        if (remoteCode <= BuildConfig.VERSION_CODE) return

        if (Build.VERSION.SDK_INT >= 33 && !granted(activity, Manifest.permission.POST_NOTIFICATIONS)) {
            if (!prefs.getBoolean("asked_notif_$remoteCode", false)) {
                prefs.edit().putBoolean("asked_notif_$remoteCode", true).apply()
                ask(Manifest.permission.POST_NOTIFICATIONS)
            }
            return
        }

        if (Build.VERSION.SDK_INT < 29 &&
            !granted(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) &&
            !prefs.getBoolean("asked_storage_$remoteCode", false)
        ) {
            prefs.edit().putBoolean("asked_storage_$remoteCode", true).apply()
            ask(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        }

        post(activity, prefs.getString("remote_name", "") ?: "")
    }

    fun download(ctx: Context) {
        if (BASE.isBlank()) return
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val name = prefs.getString("remote_name", "") ?: ""
        val sha = prefs.getString("remote_sha", "") ?: ""
        if (!SHA_REGEX.matches(sha)) {
            toast(ctx, ctx.getString(R.string.update_no_sha))
            return
        }
        val fileName = "Soalin-v$name.apk"
        val req = DownloadManager.Request(Uri.parse(APK_URL))
            .setTitle("Soalin v$name")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        if (Build.VERSION.SDK_INT >= 29 || granted(ctx, Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
        } else {
            req.setDestinationInExternalFilesDir(ctx, Environment.DIRECTORY_DOWNLOADS, fileName)
            Toast.makeText(ctx, R.string.update_no_storage, Toast.LENGTH_LONG).show()
        }
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val id = dm.enqueue(req)
        prefs.edit().putLong("dl_id", id).putString("dl_sha", sha).apply()
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
    }

    fun verifyDownload(ctx: Context, id: Long) {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (id == -1L || prefs.getLong("dl_id", -1L) != id) return
        val expected = prefs.getString("dl_sha", "") ?: ""
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        worker.execute {
            val ok = try {
                val succeeded = dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
                    c.moveToFirst() &&
                        c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) == DownloadManager.STATUS_SUCCESSFUL
                }
                if (!succeeded) return@execute
                val actual = dm.openDownloadedFile(id).use { pfd ->
                    FileInputStream(pfd.fileDescriptor).use { sha256Hex(it) }
                }
                actual.equals(expected, ignoreCase = true)
            } catch (e: Exception) {
                false
            }
            if (ok) install(ctx, id) else dm.remove(id)
            prefs.edit().remove("dl_id").remove("dl_sha").apply()
            toast(ctx, ctx.getString(if (ok) R.string.update_verified else R.string.update_bad_apk))
        }
    }

    private fun install(ctx: Context, id: Long) {
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val uri = dm.getUriForDownloadedFile(id) ?: return
        Handler(Looper.getMainLooper()).post {
            ctx.startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            )
        }
    }

    private fun sha256Hex(input: InputStream): String {
        val md = MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(8192)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            md.update(buf, 0, n)
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun toast(ctx: Context, msg: String) {
        Handler(Looper.getMainLooper()).post { Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show() }
    }

    fun later(ctx: Context) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt("notified_code", 0)
            .apply()
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
    }

    private fun granted(ctx: Context, permission: String) =
        ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    private fun post(ctx: Context, versionName: String) {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    ctx.getString(R.string.update_channel),
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply { description = ctx.getString(R.string.update_channel_desc) }
            )
        }
        val title = ctx.getString(R.string.update_title)
        val n = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_soalin)
            .setColor(ContextCompat.getColor(ctx, R.color.notif_accent))
            .setContentTitle(title)
            .setContentText(ctx.getString(R.string.update_text, versionName))
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .setBigContentTitle(title)
                    .bigText(ctx.getString(R.string.update_text_big))
            )
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setContentIntent(actionIntent(ctx, ACTION_DOWNLOAD, 0))
            .addAction(R.drawable.ic_update_download, ctx.getString(R.string.update_action_download), actionIntent(ctx, ACTION_DOWNLOAD, 1))
            .addAction(0, ctx.getString(R.string.update_later), actionIntent(ctx, ACTION_LATER, 2))
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(ctx).notify(NOTIF_ID, n)
    }

    private fun actionIntent(ctx: Context, action: String, requestCode: Int): PendingIntent =
        PendingIntent.getBroadcast(
            ctx,
            requestCode,
            Intent(ctx, UpdateReceiver::class.java).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
}

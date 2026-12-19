package com.dotleav.soalin

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/** Worker periodik setiap 6 jam untuk mengecek update APK sebagai cadangan bila push FCM terlewat. */
class UpdateWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val ok = UpdateChecker.checkNow(applicationContext)
        return if (ok) Result.success() else Result.retry()
    }
}

package com.dotleav.soalin

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.WebViewAssetLoader

/**
 * Membungkus web app Soalin (folder assets/www) di WebView.
 * Halaman dimuat dari https://appassets.androidplatform.net/assets/www/ supaya
 * localStorage, IndexedDB, dan service worker berjalan seperti di browser.
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    // Pemilih file untuk upload .docx / .pdf / .zip (input type=file di web app).
    private val pickFiles = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        filePathCallback?.onReceiveValue(if (uris.isNullOrEmpty()) null else uris.toTypedArray())
        filePathCallback = null
    }

    // Izin notifikasi / storage untuk update. Setelah jawaban, notifikasi dicoba lagi:
    // kalau izin baru diberikan, notifikasi langsung muncul.
    private val askPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        UpdateChecker.notifyIfPending(this) { }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        setContentView(web)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true            // localStorage & IndexedDB
            cacheMode = android.webkit.WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false  // suara benar/salah
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(true)                      // pinch-to-zoom
            builtInZoomControls = true
            displayZoomControls = false               // sembunyikan tombol +/- bawaan
        }
        CookieManager.getInstance().setAcceptCookie(true)
        web.addJavascriptInterface(NativeBridge(), "SoalinNative")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            // Link eksternal (mis. "Download template" ke Google Drive) dibuka di browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") return false
                startActivity(Intent(Intent.ACTION_VIEW, url))
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                callback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                pickFiles.launch("*/*")
                return true
            }
        }

        // Tombol Back: beri kesempatan web app menutup modal/drawer/kembali ke daftar paket dulu.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript(
                    "(function(){return typeof handleAppBack==='function'?handleAppBack():false;})()"
                ) { result ->
                    if (result == "true") return@evaluateJavascript
                    if (web.canGoBack()) {
                        web.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })

        // Muat WebView dulu agar tampilan pertama muncul secepat mungkin.
        if (savedInstanceState == null) {
            web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        } else {
            web.restoreState(savedInstanceState)
        }

        // Tunda cek update & langganan FCM sampai render awal selesai.
        web.postDelayed({
            if (!isFinishing && !isDestroyed) {
                UpdateChecker.check(this) { askPermission.launch(it) }
                UpdateChecker.schedulePeriodicCheck(this)
                UpdateChecker.subscribeToUpdatesTopic(this)
            }
        }, 2500L)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    /** Jembatan dari JS. Sengaja sempit: hanya versi app. */
    class NativeBridge {
        @JavascriptInterface
        fun versionName(): String = BuildConfig.VERSION_NAME
    }
}

package com.kromavault.gallery

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.io.File

/**
 * Isolated (:crash process) plain Android Activity with zero Compose/ML/TFLite dependencies.
 * Only shown when an actual uncaught Throwable kills the main process.
 */
class CrashReportActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val traceFromIntent = intent?.getStringExtra(EXTRA_STACK_TRACE)
        val traceText = if (!traceFromIntent.isNullOrBlank()) {
            traceFromIntent
        } else {
            runCatching {
                val f = File(filesDir, KromaApplication.CRASH_LOG_FILE)
                if (f.exists()) f.readText().take(8000) else "No crash details recorded."
            }.getOrDefault("No crash details recorded.")
        }

        val dp = resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#090A0E"))
            setPadding(px(18), px(42), px(18), px(24))
        }

        val title = TextView(this).apply {
            text = "SmritiNilay stopped unexpectedly"
            setTextColor(Color.WHITE)
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
        }
        root.addView(title)

        val subtitle = TextView(this).apply {
            text = "Copy or screenshot the error below so it can be fixed:"
            setTextColor(Color.parseColor("#A1A7B5"))
            textSize = 13f
            setPadding(0, px(6), 0, px(12))
        }
        root.addView(subtitle)

        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#141720"))
            setPadding(px(12), px(12), px(12), px(12))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        val traceView = TextView(this).apply {
            text = traceText
            setTextColor(Color.parseColor("#F87171"))
            textSize = 11f
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
        }
        scroll.addView(traceView)
        root.addView(scroll)

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, px(14), 0, 0)
        }

        val copyBtn = Button(this).apply {
            text = "Copy Error"
            setOnClickListener {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText("SmritiNilay Crash", traceText))
                Toast.makeText(this@CrashReportActivity, "Error copied", Toast.LENGTH_SHORT).show()
            }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = px(8)
            }
        }
        btnRow.addView(copyBtn)

        val retryBtn = Button(this).apply {
            text = "Retry App"
            setOnClickListener {
                val launch = Intent(this@CrashReportActivity, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                }
                startActivity(launch)
                finish()
            }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        btnRow.addView(retryBtn)

        root.addView(btnRow)
        setContentView(root)
    }

    companion object {
        const val EXTRA_STACK_TRACE = "extra_stack_trace"
    }
}

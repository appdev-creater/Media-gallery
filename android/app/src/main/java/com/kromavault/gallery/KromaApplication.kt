package com.kromavault.gallery

import android.app.Application
import android.content.Intent
import android.os.Process
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import kotlin.system.exitProcess

class KromaApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        // Do not attach recursive handler inside the isolated :crash viewer process
        val procName = runCatching {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                getProcessName()
            } else {
                ""
            }
        }.getOrDefault("")
        if (procName.endsWith(":crash")) return

        val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                val sw = StringWriter()
                PrintWriter(sw).use { pw ->
                    pw.println("Thread: ${thread.name}")
                    pw.println("Device: ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL} (SDK ${android.os.Build.VERSION.SDK_INT})")
                    pw.println()
                    throwable.printStackTrace(pw)
                }
                val reportText = sw.toString().take(8000)

                runCatching {
                    File(filesDir, CRASH_LOG_FILE).writeText(reportText)
                }

                val intent = Intent(this, CrashReportActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    putExtra(CrashReportActivity.EXTRA_STACK_TRACE, reportText)
                }
                startActivity(intent)
                Thread.sleep(300L)
            } catch (_: Throwable) {
                previousHandler?.uncaughtException(thread, throwable)
            } finally {
                Process.killProcess(Process.myPid())
                exitProcess(10)
            }
        }
    }

    companion object {
        const val CRASH_LOG_FILE = "last_crash.txt"
    }
}

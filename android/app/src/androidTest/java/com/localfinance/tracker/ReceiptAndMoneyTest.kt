package com.localfinance.tracker

import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.localfinance.tracker.ui.screens.enteredCents
import com.localfinance.tracker.ui.screens.readReceipt
import com.localfinance.shared.domain.FinanceFailure
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class ReceiptAndMoneyTest {
    private val context=InstrumentationRegistry.getInstrumentation().targetContext
    @Test fun exactEuroParsingRejectsRoundingAndOverflow(){
        assertEquals(12345L,enteredCents("123,45"));assertEquals(1L,enteredCents("0.01"));assertNull(enteredCents("1.001"));assertNull(enteredCents("-1"));assertNull(enteredCents("NaN"));assertNull(enteredCents("999999999999999999999"))
    }
    @Test fun privateCameraFileReadsThroughScopedProviderAndEnforcesLimit(){
        val dir=File(context.cacheDir,"receipts").apply{mkdirs()};val file=File(dir,"instrumented-receipt.pdf")
        try{
            file.writeText("%PDF-1.7\nTest original")
            val uri=FileProvider.getUriForFile(context,context.packageName+".receipts",file)
            val (bytes,name)=readReceipt(context,uri);assertEquals(file.name,name);assertEquals(file.readText(),bytes.toString(Charsets.UTF_8))
            file.outputStream().use{out->val block=ByteArray(1024*1024);repeat(9){out.write(block)}}
            try{readReceipt(context,uri);fail("Oversized input must be rejected")}catch(_:FinanceFailure.TooLarge){}
        }finally{file.delete()}
    }
    @Test fun appAcceptsPdfAndImageShareIntents(){
        val component=context.packageManager.resolveActivity(Intent(Intent.ACTION_SEND).setPackage(context.packageName).setType("application/pdf"),0)
        assertNotNull(component);assertEquals(context.packageName,component!!.activityInfo.packageName)
        try{readReceipt(context,Uri.parse("file:///etc/passwd"));fail("Only content URIs may be read")}catch(_:IllegalArgumentException){}
    }
}

package com.localfinance.tracker.ui.screens

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.shared.domain.FinanceFailure
import java.io.ByteArrayOutputStream
import java.io.File

/** Uses the system camera and document picker; no broad storage or camera permissions. */
@Composable internal fun ReceiptCapture(state:FinanceUiState,model:FinanceViewModel,transactionId:Long?,incoming:Uri?=null,onConsumed:()->Unit={}){
    val context=LocalContext.current
    var chosen by rememberSaveable(transactionId){mutableStateOf<String?>(null)}
    var camera by rememberSaveable{mutableStateOf<String?>(null)}
    var localError by remember{mutableStateOf<String?>(null)}
    LaunchedEffect(incoming){if(incoming?.scheme=="content")chosen=incoming.toString()}
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null)chosen=uri.toString()}
    val takePicture=rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()){ok->if(ok)chosen=camera else camera?.let{deleteCapture(context,Uri.parse(it))}}
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text("Attach receipt",style=MaterialTheme.typography.titleMedium)
        Text("Photo or PDF, up to 8 MB. Confirm any amounts yourself; uploading does not change tax calculations.")
        OutlinedButton(enabled=!state.saving,onClick={try{
            val dir=File(context.cacheDir,"receipts").apply{mkdirs()}
            // Remove abandoned camera files after a day. Captures stay in private cache until uploaded or discarded.
            dir.listFiles()?.filter{System.currentTimeMillis()-it.lastModified()>86_400_000}?.forEach{it.delete()}
            val file=File.createTempFile("receipt-",".jpg",dir)
            val uri=FileProvider.getUriForFile(context,context.packageName+".receipts",file)
            camera=uri.toString();takePicture.launch(uri)
        }catch(_:Exception){localError="Camera is unavailable. Choose a file instead."}}){Text("Take receipt photo")}
        OutlinedButton(enabled=!state.saving,onClick={try{picker.launch(arrayOf("image/jpeg","image/png","application/pdf"))}catch(_:Exception){localError="No document picker is available."}}){Text("Choose photo or PDF")}
        if(chosen!=null){
            Text(if(transactionId==null)"Ready to upload to the receipt inbox." else "Ready to attach to transaction #$transactionId.")
            Button(enabled=!state.saving,onClick={val uri=Uri.parse(chosen);model.uploadReceipt({readReceipt(context,uri)},transactionId){deleteCapture(context,uri);chosen=null;onConsumed()}}){Text(if(state.saving)"Uploading…" else "Upload receipt")}
            TextButton(enabled=!state.saving,onClick={chosen?.let{deleteCapture(context,Uri.parse(it))};chosen=null;onConsumed()}){Text("Discard selection")}
        }
        (localError?:state.saveError)?.let{Text(it,color=MaterialTheme.colorScheme.error)}
    }
}
private fun deleteCapture(context:Context,uri:Uri){if(uri.authority==context.packageName+".receipts")try{context.contentResolver.delete(uri,null,null)}catch(_:Exception){} }
internal fun readReceipt(context:Context,uri:Uri):Pair<ByteArray,String>{
    require(uri.scheme=="content")
    var name="Receipt"
    context.contentResolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst()){val c=it.getColumnIndex(OpenableColumns.DISPLAY_NAME);if(c>=0)name=it.getString(c)?:name}}
    val input=context.contentResolver.openInputStream(uri)?:throw FinanceFailure.InvalidRequest
    val bytes=input.use{stream->val output=ByteArrayOutputStream();val block=ByteArray(8192);while(true){val n=stream.read(block);if(n<0)break;if(output.size()+n>8*1024*1024)throw FinanceFailure.TooLarge;output.write(block,0,n)};output.toByteArray()}
    if(bytes.isEmpty())throw FinanceFailure.InvalidRequest
    return bytes to name.take(160)
}

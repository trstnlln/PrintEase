@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.printease.app

import android.content.Intent
import android.graphics.Bitmap
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun PreviewDialog(
    name: String,
    documents: Documents,
    load: suspend () -> File,
    onClose: () -> Unit,
    printOptions: PrintOptions? = null,
    deleteLoadedFile: Boolean = false,
    onDownload: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val activity = LocalActivity.current
    var preparingPrint by remember { mutableStateOf(false) }
    var printError by remember { mutableStateOf<String?>(null) }
    var file by remember { mutableStateOf<File?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    val initialPage = (printOptions?.pageRanges?.firstOrNull()?.start ?: 1) - 1
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialPage)
    val scope = rememberCoroutineScope()
    var printLayout by rememberSaveable { mutableStateOf(printOptions != null) }
    var pages by remember { mutableIntStateOf(0) }
    LaunchedEffect(retry) {
        error = null
        var owned: File? = null
        try {
            val result = load()
            if (deleteLoadedFile) owned = result
            pages = withContext(Dispatchers.IO) { documents.inspect(result, name).pages }
            file = result
            if (deleteLoadedFile) kotlinx.coroutines.awaitCancellation()
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            error = friendlyError(e)
        } finally {
            owned?.delete()
        }
    }
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    navigationIcon = {
                        PressIconButton(onClose) { Icon(Icons.Default.Close, "Close PDF") }
                    },
                    actions = {
                        if (file != null)
                            PressIconButton({
                                runCatching {
                                        val uri =
                                            FileProvider.getUriForFile(
                                                context,
                                                "${context.packageName}.files",
                                                file!!,
                                            )
                                        context.startActivity(
                                            Intent.createChooser(
                                                Intent(Intent.ACTION_VIEW)
                                                    .setDataAndType(uri, "application/pdf")
                                                    .addFlags(
                                                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                                                    ),
                                                "Open PDF",
                                            )
                                        )
                                    }
                                    .onFailure {
                                        error = "No PDF viewer is installed. Use the preview below."
                                    }
                            }) {
                                Icon(Icons.AutoMirrored.Filled.OpenInNew, "Open in another app")
                            }
                    },
                )
            },
            bottomBar = {
                if (file != null && pages > 0)
                    Surface {
                        val page =
                            if (listState.canScrollBackward && !listState.canScrollForward)
                                pages - 1
                            else listState.firstVisibleItemIndex.coerceIn(0, pages - 1)
                        Row(
                            Modifier.fillMaxWidth().navigationBarsPadding().padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            PressTextButton(
                                { scope.launch { listState.scrollToItem(page - 1) } },
                                enabled = page > 0,
                            ) {
                                Text("Previous")
                            }
                            Text("${page + 1} / $pages")
                            PressTextButton(
                                { scope.launch { listState.scrollToItem(page + 1) } },
                                enabled = page < pages - 1,
                            ) {
                                Text("Next")
                            }
                        }
                    }
            },
        ) { padding ->
            Box(
                Modifier.fillMaxSize()
                    .padding(padding)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    error != null ->
                        Column(
                            Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(error!!)
                            PressTextButton({
                                error = null
                                file = null
                                retry++
                            }) {
                                Text("Retry preview")
                            }
                        }
                    file != null -> {
                        val source = requireNotNull(file)
                        Column(Modifier.fillMaxSize()) {
                            if (printOptions != null) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        "${paperLabel(printOptions.paper)} · ${printOptions.scaleLabel}",
                                        Modifier.weight(1f),
                                        style = MaterialTheme.typography.bodyMedium,
                                    )
                                    PressTextButton({ printLayout = !printLayout }) {
                                        Text(
                                            if (printLayout) "View original PDF"
                                            else "View print layout"
                                        )
                                    }
                                }
                            }
                            if (onDownload != null && printOptions != null) {
                                Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                                    Row(
                                        Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        PressButton(
                                            onClick = {
                                                preparingPrint = true
                                                printError = null
                                                scope.launch {
                                                    try {
                                                        printOrderFile(
                                                            activity
                                                                ?: error(
                                                                    "Printing is unavailable."
                                                                ),
                                                            name,
                                                            source,
                                                            printOptions,
                                                        )
                                                    } catch (error: Exception) {
                                                        if (
                                                            error
                                                                is
                                                                kotlinx.coroutines.CancellationException
                                                        )
                                                            throw error
                                                        printError = friendlyError(error)
                                                    } finally {
                                                        preparingPrint = false
                                                    }
                                                }
                                            },
                                            enabled = !preparingPrint,
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Icon(Icons.Default.Print, null, Modifier.size(18.dp))
                                            Spacer(Modifier.width(6.dp))
                                            Text(if (preparingPrint) "Preparing…" else "Print")
                                        }
                                        PressOutlinedButton(
                                            onClick = onDownload,
                                            enabled = !preparingPrint,
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Text("Download PDF")
                                        }
                                    }
                                    if (printOptions.copies > 1)
                                        Text(
                                            "Set ${printOptions.copies} copies in the print dialog.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    printError?.let {
                                        Text(
                                            it,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.error,
                                            modifier =
                                                Modifier.semantics {
                                                    liveRegion = LiveRegionMode.Polite
                                                },
                                        )
                                    }
                                }
                            }
                            val renderPage: suspend (Int) -> Pair<Bitmap, Boolean> =
                                remember(documents, source, printOptions, printLayout) {
                                    { page ->
                                        if (printLayout && printOptions != null)
                                            documents.renderPrint(source, page, printOptions)
                                        else documents.render(source, page) to false
                                    }
                                }
                            ScrollablePreviewPages(
                                pages,
                                listState,
                                Modifier.weight(1f),
                                renderPage,
                            )
                        }
                    }
                    else -> CircularProgressIndicator()
                }
            }
        }
    }
}

@Composable
internal fun ScrollablePreviewPages(
    pages: Int,
    listState: LazyListState,
    modifier: Modifier,
    renderPage: suspend (Int) -> Pair<Bitmap, Boolean>,
) {
    LazyColumn(
        modifier.fillMaxWidth(),
        state = listState,
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(pages) { page -> PreviewPage(page, pages, renderPage) }
    }
}

@Composable
private fun PreviewPage(page: Int, count: Int, renderPage: suspend (Int) -> Pair<Bitmap, Boolean>) {
    val rendered by
        produceState<Result<Pair<Bitmap, Boolean>>?>(null, page, renderPage) {
            value = null
            try {
                value = Result.success(renderPage(page))
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                value = Result.failure(error)
            }
        }
    val result = rendered
    val (bitmap, clipped) = result?.getOrNull() ?: (null to false)
    if (bitmap != null) {
        Image(
            bitmap.asImageBitmap(),
            "Page ${page + 1} of $count",
            Modifier.fillMaxWidth().aspectRatio(bitmap.width.toFloat() / bitmap.height),
        )
        if (clipped)
            Text(
                "Page ${page + 1}: Actual size may cut off content. Use Fit to paper to keep the whole page.",
                Modifier.padding(top = 6.dp),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
            )
    } else {
        Box(
            Modifier.fillMaxWidth()
                .aspectRatio(210f / 297)
                .background(MaterialTheme.colorScheme.surface),
            contentAlignment = Alignment.Center,
        ) {
            if (result?.isFailure == true)
                Text("Page ${page + 1} could not be displayed.", Modifier.padding(16.dp))
            else CircularProgressIndicator()
        }
    }
}

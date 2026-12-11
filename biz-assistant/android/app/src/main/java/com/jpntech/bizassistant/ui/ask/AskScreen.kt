package com.jpntech.bizassistant.ui.ask

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.jpntech.bizassistant.data.Repository
import com.jpntech.bizassistant.data.remote.AskSource
import com.jpntech.bizassistant.data.remote.AskTurn
import com.jpntech.bizassistant.ui.common.AssistantRing
import com.jpntech.bizassistant.ui.common.Pill
import com.jpntech.bizassistant.ui.theme.BizColors
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatMessage(val role: String, val text: String, val sources: List<AskSource> = emptyList(), val error: Boolean = false)

/** 저장된 통화와 기록에 대해 묻고 답하는 대화. 앱이 살아 있는 동안 대화가 유지된다. */
class AskViewModel(private val repo: Repository) : ViewModel() {
    private val _messages = MutableStateFlow<List<ChatMessage>>(emptyList())
    val messages: StateFlow<List<ChatMessage>> = _messages
    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy

    fun send(question: String) {
        val q = question.trim()
        if (q.isEmpty() || _busy.value) return
        val history = _messages.value.filter { !it.error }.takeLast(10).map { AskTurn(it.role, it.text) }
        _messages.update { it + ChatMessage("user", q) }
        _busy.value = true
        viewModelScope.launch {
            try {
                val res = repo.api.ask(q, history)
                _messages.update { it + ChatMessage("assistant", res.answer, res.sources) }
            } catch (e: Exception) {
                _messages.update { it + ChatMessage("assistant", "답하지 못했습니다: ${e.message}", error = true) }
            } finally { _busy.value = false }
        }
    }

    fun clear() { _messages.value = emptyList() }
}

private val SUGGESTIONS = listOf(
    "오늘 뭘 해야 하지?",
    "이번 주에 받을 돈이 있어?",
    "최근 누수 관련 통화 찾아줘",
    "아직 답 안 한 통화 있어?",
)

@Composable
fun AskScreen(vm: AskViewModel, onOpenRecord: (String) -> Unit, onOpenPending: (String) -> Unit) {
    val messages by vm.messages.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()
    LaunchedEffect(messages.size, busy) { if (messages.isNotEmpty()) listState.animateScrollToItem(messages.size + 1) }

    Column(Modifier.fillMaxSize()) {
        LazyColumn(state = listState, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    AssistantRing(live = busy, modifier = Modifier.padding(top = 2.dp))
                    Column(Modifier.weight(1f)) {
                        Text("무엇이든 물어보세요", style = MaterialTheme.typography.titleMedium, color = BizColors.Text)
                        Text("저장된 통화 전사본과 기록, 할 일, 일정, 금전을 뒤져 답합니다. 누구와 무슨 얘기를 했는지, 전화번호, 금액, 날짜 같은 것을 물으면 됩니다.", style = MaterialTheme.typography.bodySmall, color = BizColors.Muted)
                    }
                }
            }
            if (messages.isEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        SUGGESTIONS.forEach { s ->
                            FilterChip(selected = false, onClick = { vm.send(s) }, label = { Text(s) }, colors = FilterChipDefaults.filterChipColors(containerColor = BizColors.Panel, labelColor = BizColors.Text))
                        }
                    }
                }
            }
            items(messages.size) { i ->
                val m = messages[i]
                if (m.role == "user") {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text(m.text, style = MaterialTheme.typography.bodyMedium, color = BizColors.Text, modifier = Modifier.widthIn(max = 320.dp).background(BizColors.Panel, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 10.dp))
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.padding(top = 6.dp).size(8.dp).background(if (m.error) BizColors.Amber else BizColors.Signal, CircleShape))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(m.text, style = MaterialTheme.typography.bodyLarge, color = if (m.error) BizColors.Amber else BizColors.Text)
                            if (m.sources.isNotEmpty()) {
                                Text("근거가 된 통화", style = MaterialTheme.typography.labelSmall, color = BizColors.Muted)
                                m.sources.forEach { s ->
                                    Row(
                                        Modifier.fillMaxWidth().clickable { if (s.kind == "record") onOpenRecord(s.uid) else onOpenPending(s.uid) }
                                            .background(BizColors.Panel, RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(Modifier.weight(1f)) {
                                            Text(s.title, style = MaterialTheme.typography.bodySmall, color = BizColors.Text, fontWeight = FontWeight.Medium)
                                            Text(s.date, style = MaterialTheme.typography.labelSmall, color = BizColors.Muted)
                                        }
                                        Pill(if (s.kind == "record") "기록" else "확인 대기", if (s.kind == "record") BizColors.Muted else BizColors.Signal)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (busy) {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(8.dp).background(BizColors.Signal, CircleShape))
                        Text("기록을 뒤져 보고 있습니다", style = MaterialTheme.typography.bodyMedium, color = BizColors.Muted)
                    }
                }
            }
            if (messages.isNotEmpty()) item { TextButton(onClick = vm::clear) { Text("대화 지우기", color = BizColors.Muted) } }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = input, onValueChange = { input = it }, modifier = Modifier.weight(1f),
                placeholder = { Text("예: 임성재 대리 입금 얘기가 뭐였지?", color = BizColors.Dim) }, maxLines = 4,
            )
            Box(
                Modifier.size(48.dp).background(if (input.isBlank() || busy) BizColors.Line else BizColors.Signal, CircleShape)
                    .clickable(enabled = input.isNotBlank() && !busy) { vm.send(input); input = "" },
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.AutoMirrored.Outlined.Send, contentDescription = "보내기", tint = if (input.isBlank() || busy) BizColors.Muted else BizColors.OnSignal, modifier = Modifier.size(20.dp)) }
        }
    }
}

@Suppress("unused")
private val unusedColor: Color = Color.Unspecified
@Suppress("unused")
private val unusedSpacer = Modifier.height(0.dp).width(0.dp)

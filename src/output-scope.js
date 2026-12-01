// Prefer DSH semantic attributes so plugin/custom tool renderers share the same policy.
export const TOOL='[data-chat-call-id],[data-tool],.ztWv_q_callRow'
export const AUXILIARY='[data-chat-flow-kind="command"],[data-chat-flow-kind="manual-compaction"],[data-chat-flow-kind="context"],[data-chat-flow-kind="compaction"],[data-chat-flow-kind="turn-error"],[data-chat-flow-kind="turn-max-tokens"],[data-chat-flow-kind="unknown"],[data-process-activity],[data-context-summary],[data-generation-continuation]'
export const REALTIME_OBJECT=TOOL+','+AUXILIARY
export const NON_BODY=REALTIME_OBJECT+',[data-variant="think"],[data-chat-group-part="reasoning"],[data-turn-process-inline],.lcKema_summary,[data-markdown-variant="compact"]'
export const isResponseBody=element=>Boolean(element?.closest('[class*="markdown"],[data-markdown-variant="default"]'))&&!element.closest(NON_BODY)

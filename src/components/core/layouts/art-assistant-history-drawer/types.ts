export interface AssistantHistoryItem {
  id: string
  title: string
  updateTime?: string
  lastMessage?: { content: string } | null
}

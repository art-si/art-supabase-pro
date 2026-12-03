export function dictionaryItem(
  value: string,
  name: string,
  label = name
): Api.DataCenter.DictListItem {
  return { value, name, label, code: value, status: '1' }
}

export function dictionaryMap(options: Record<string, { label: string; value: string }[]>) {
  return Object.fromEntries<Api.DataCenter.DictListItem[]>(
    Object.entries(options).map(([code, entries]) => [
      code,
      entries.map(({ value, label }) => dictionaryItem(value, label))
    ])
  )
}

import type { InjectionKey, Ref } from 'vue'

type Entry = Api.DataCenter.DictListItem
type Group = Api.DataCenter.DictTypeItem

/** A catalog with a fixed type hierarchy can supply its own data and entry permissions. */
export interface DictionarySource {
  types: Readonly<Ref<Group[]>>
  initialTypeId: string
  entries: (type: Group) => Entry[]
  canCreate: (type: Group) => boolean
  canEdit: (type: Group) => boolean
  permission: string
  edit: (type: Group, entry?: Entry) => void
}

export const dictionarySourceKey: InjectionKey<DictionarySource> = Symbol('dictionary-source')

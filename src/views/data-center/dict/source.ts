import type { InjectionKey, Ref } from 'vue'

type Entry = Api.DataCenter.DictListItem
type Group = Api.DataCenter.DictTypeItem

/** A catalog with a fixed type hierarchy can supply its own data and entry permissions. */
export interface DictionarySource {
  selectedId?: Ref<string>
  createType?: (parent?: Group) => void
  canCreateChildType?: (parent: Group) => boolean
  /** A protected node may expose disabled actions with a reason to a permitted maintainer. */
  typeLockReason?: (type: Group) => string | undefined
  deleteTypeLockReason?: (type: Group) => string | undefined
  editType?: (type: Group) => void
  deleteType?: (type: Group) => void
  canManageType?: (type: Group) => boolean
  canDeleteType?: (type: Group) => boolean
  refresh?: () => Promise<void>
  view?: (type: Group, entry: Entry) => void
  toggle?: (type: Group, entry: Entry) => void
  remove?: (type: Group, entry: Entry) => void
  canToggle?: (type: Group) => boolean
  canRemove?: (type: Group) => boolean
  types: Readonly<Ref<Group[]>>
  initialTypeId: string
  entries: (type: Group) => Entry[]
  canCreate: (type: Group) => boolean
  canEdit: (type: Group) => boolean
  permission: string
  edit: (type: Group, entry?: Entry) => void
}

export const dictionarySourceKey: InjectionKey<DictionarySource> = Symbol('dictionary-source')

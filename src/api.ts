import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import type {
  AppSettings,
  ArchivePack,
  BulkPhotoResult,
  CameraEntry,
  ChannelConfig,
  ClipRecord,
  DashboardQuery,
  DashboardResponse,
  DatabaseQuery,
  ExportRequest,
  GroupSuggestion,
  ImportResult,
  PersonDetailResponse,
  PersonGroup,
  StartupUpdateStatus,
  UpdateInfo,
} from './types';

export const api = {
  getSettings: () => invoke<AppSettings>('cmd_get_settings'),
  updateSetting: (key: string, value: string) => invoke<void>('cmd_update_setting', { key, value }),

  importXmls: (paths: string[], archiveName?: string) =>
    invoke<ImportResult>('cmd_import_xmls', { paths, archiveName: archiveName ?? null }),

  queryDashboard: (query: DashboardQuery) =>
    invoke<DashboardResponse>('cmd_query_dashboard', { query }),

  queryPersonDetail: (personName: string, query: DashboardQuery) =>
    invoke<PersonDetailResponse>('cmd_query_person_detail', { personName, query }),

  queryDatabase: (query: DatabaseQuery) =>
    invoke<ClipRecord[]>('cmd_query_database', { query }),

  listChannels: () => invoke<ChannelConfig[]>('cmd_list_channels'),
  addChannel: (name: string, pattern: string, descText: string) =>
    invoke<ChannelConfig>('cmd_add_channel', { name, pattern, descText }),
  setChannelLogo: (channelId: number, imagePath: string) =>
    invoke<string>('cmd_set_channel_logo', { channelId, imagePath }),
  toggleChannel: (id: number) => invoke<void>('cmd_toggle_channel', { id }),
  updateChannel: (id: number, name: string, pattern: string, descText: string) =>
    invoke<ChannelConfig>('cmd_update_channel', { id, name, pattern, descText }),
  renamePerson: (oldName: string, newName: string) =>
    invoke<void>('cmd_rename_person', { oldName, newName }),
  updatePersonLocation: (personName: string, newLocation: string) =>
    invoke<void>('cmd_update_person_location', { personName, newLocation }),
  deleteChannel: (id: number) => invoke<void>('cmd_delete_channel', { id }),

  setPersonPhoto: (personName: string, imagePath: string) =>
    invoke<string>('cmd_set_person_photo', { personName, imagePath }),
  importPhotoFolder: (folderPath: string) =>
    invoke<BulkPhotoResult>('cmd_import_photo_folder', { folderPath }),

  listCameras: () => invoke<CameraEntry[]>('cmd_list_cameras'),
  addCamera: (code: string, label: string) => invoke<CameraEntry>('cmd_add_camera', { code, label }),
  updateCamera: (code: string, label: string, excluded: boolean) =>
    invoke<void>('cmd_update_camera', { code, label, excluded }),
  deleteCamera: (code: string) => invoke<void>('cmd_delete_camera', { code }),

  listGroups: () => invoke<PersonGroup[]>('cmd_list_groups'),
  suggestGroups: () => invoke<GroupSuggestion[]>('cmd_suggest_groups'),
  applyGroupSuggestion: (groupName: string, color: string, members: string[]) =>
    invoke<PersonGroup>('cmd_apply_group_suggestion', { groupName, color, members }),
  createGroup: (name: string, color: string) => invoke<PersonGroup>('cmd_create_group', { name, color }),
  deleteGroup: (id: number) => invoke<void>('cmd_delete_group', { id }),
  toggleGroupMember: (groupId: number, personName: string) =>
    invoke<boolean>('cmd_toggle_group_member', { groupId, personName }),
  listKnownPeople: () => invoke<[string, string, number][]>('cmd_list_known_people'),

  listArchives: () => invoke<ArchivePack[]>('cmd_list_archives'),
  toggleArchive: (id: number) => invoke<void>('cmd_toggle_archive', { id }),
  deleteArchive: (id: number) => invoke<void>('cmd_delete_archive', { id }),

  exportReport: (req: ExportRequest) => invoke<string>('cmd_export_report', { req }),
  backupDatabase: (destPath: string) => invoke<string>('cmd_backup_database', { destPath }),
  restoreDatabase: (srcPath: string) => invoke<void>('cmd_restore_database', { srcPath }),

  checkUpdate: () => invoke<UpdateInfo>('cmd_check_update'),
  downloadAndInstallUpdate: (info: UpdateInfo) =>
    invoke<void>('cmd_download_and_install_update', { info }),
  takeUpdateStatus: () => invoke<StartupUpdateStatus>('cmd_take_update_status'),
  openExternalUrl: (url: string) => invoke<void>('cmd_open_external_url', { url }),

  pickXmlFiles: async (): Promise<string[]> => {
    const res = await open({
      multiple: true,
      filters: [{ name: 'Cinegy XML', extensions: ['xml'] }],
    });
    if (!res) return [];
    return Array.isArray(res) ? res : [res];
  },

  pickFolder: async (): Promise<string | null> => {
    const res = await open({ directory: true, multiple: false });
    if (!res) return null;
    return Array.isArray(res) ? res[0] : res;
  },

  pickImageFile: async (): Promise<string | null> => {
    const res = await open({
      multiple: false,
      filters: [{ name: 'Görsel Dosyası', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (!res) return null;
    return Array.isArray(res) ? res[0] : res;
  },

  pickSavePath: async (defaultName: string, format: 'xlsx' | 'docx'): Promise<string | null> => {
    const filter =
      format === 'docx'
        ? { name: 'Word Belgesi', extensions: ['docx'] }
        : { name: 'Excel Çalışma Kitabı', extensions: ['xlsx'] };
    const res = await save({
      defaultPath: defaultName,
      filters: [filter],
    });
    return res ?? null;
  },

  pickBackupSavePath: async (): Promise<string | null> => {
    const res = await save({
      defaultPath: 'cinegy_rapor_yedek.db',
      filters: [{ name: 'Veritabanı Yedeği', extensions: ['db'] }],
    });
    return res ?? null;
  },

  pickBackupOpenPath: async (): Promise<string | null> => {
    const res = await open({
      multiple: false,
      filters: [{ name: 'Veritabanı Yedeği', extensions: ['db'] }],
    });
    if (!res) return null;
    return Array.isArray(res) ? res[0] : res;
  },
};

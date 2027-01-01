import { Platform, Share } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { loadExpoSharing } from '../utils/posterPdfExport';

export interface ExportableDocument {
  id: string;
  file_name: string;
  content_type?: string;
}

type SharingModule = {
  isAvailableAsync: () => Promise<boolean>;
  shareAsync: (
    url: string,
    options?: { mimeType?: string; dialogTitle?: string; UTI?: string }
  ) => Promise<void>;
};

function loadSharing(): SharingModule | null {
  // This guard also protects binaries released before native sharing was added.
  return loadExpoSharing();
}

function safeFileName(doc: ExportableDocument): string {
  let name = (doc.file_name || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!/\.[a-zA-Z0-9]{2,5}$/.test(name)) {
    const ext =
      doc.content_type === 'application/pdf'
        ? '.pdf'
        : doc.content_type === 'image/png'
        ? '.png'
        : doc.content_type === 'image/webp'
        ? '.webp'
        : doc.content_type?.startsWith('image/')
        ? '.jpg'
        : '';
    name += ext;
  }
  return name.slice(-120);
}

function utiFor(contentType?: string): string | undefined {
  if (contentType === 'application/pdf') return 'com.adobe.pdf';
  if (contentType === 'image/png') return 'public.png';
  if (contentType === 'image/jpeg') return 'public.jpeg';
  return undefined;
}

/**
 * Download or share a document through the existing, permission-checked view URL.
 * Files are fetched only when the user chooses one of these actions.
 */
export async function exportMobileDocument(params: {
  doc: ExportableDocument;
  mode: 'download' | 'share';
  getUrl: () => Promise<string | null>;
  title: string;
  temporaryLinkMessage: string;
}): Promise<'done' | 'saved' | 'canceled' | 'link'> {
  const { doc, mode, getUrl, title, temporaryLinkMessage } = params;
  const mime = doc.content_type || 'application/octet-stream';
  const name = safeFileName(doc);

  const FileSystem =
    require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');

  let androidDirectory: string | null = null;
  if (mode === 'download' && Platform.OS === 'android') {
    const permission =
      await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return 'canceled';
    androidDirectory = permission.directoryUri;
  }

  const url = await getUrl();
  if (!url) throw new Error('Document URL unavailable');

  if (!FileSystem.cacheDirectory) {
    await WebBrowser.openBrowserAsync(url);
    return 'done';
  }

  const root = FileSystem.cacheDirectory + 'user-documents/';
  // Remove files left by the previous operation before storing private documents.
  await FileSystem.deleteAsync(root, { idempotent: true }).catch(
    () => undefined
  );
  const dir = root + doc.id.replace(/[^a-zA-Z0-9_-]/g, '_') + '/';
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const result = await FileSystem.downloadAsync(url, dir + name);
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(dir, { idempotent: true }).catch(
      () => undefined
    );
    throw new Error('Document download failed');
  }

  if (androidDirectory) {
    const baseName = name.replace(/\.[a-zA-Z0-9]{2,5}$/, '');
    try {
      const destination =
        await FileSystem.StorageAccessFramework.createFileAsync(
          androidDirectory,
          baseName,
          mime
        );
      const content = await FileSystem.readAsStringAsync(result.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await FileSystem.StorageAccessFramework.writeAsStringAsync(
        destination,
        content,
        {
          encoding: FileSystem.EncodingType.Base64,
        }
      );
      return 'saved';
    } finally {
      await FileSystem.deleteAsync(dir, { idempotent: true }).catch(
        () => undefined
      );
    }
  }

  const Sharing = loadSharing();
  if (Sharing?.isAvailableAsync && (await Sharing.isAvailableAsync())) {
    // On iOS the system sheet also offers "Save to Files".
    await Sharing.shareAsync(result.uri, {
      mimeType: mime,
      dialogTitle: title,
      UTI: utiFor(doc.content_type),
    });
    if (Platform.OS === 'ios') {
      await FileSystem.deleteAsync(dir, { idempotent: true }).catch(
        () => undefined
      );
    }
    return 'done';
  }

  if (Platform.OS === 'ios') {
    await Share.share({ url: result.uri, title });
    await FileSystem.deleteAsync(dir, { idempotent: true }).catch(
      () => undefined
    );
    return 'done';
  }

  // Android devices without the file-sharing module: share the temporary link.
  await Share.share({
    message: title + '\n' + url + '\n' + temporaryLinkMessage,
    title,
  });
  return 'link';
}

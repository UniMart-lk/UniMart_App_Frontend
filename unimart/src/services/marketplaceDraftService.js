import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getUser } from './storage';

const WEB_STORAGE_KEY = 'unimart_marketplace_drafts';

async function getOwnerId() {
  const user = await getUser();
  const userId = Number(user?.id);
  if (!Number.isInteger(userId) || userId < 1) {
    throw new Error('Sign in to access your saved drafts.');
  }
  return String(userId);
}

function getDraftFile(userId) {
  const directory = new Directory(Paths.document, 'marketplace-drafts');
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return new File(directory, `${userId}.json`);
}

function parseDrafts(value) {
  const drafts = JSON.parse(value);
  if (!Array.isArray(drafts)) {
    throw new Error('Saved product drafts have an invalid format.');
  }
  return drafts;
}

async function readDrafts(userId) {
  if (Platform.OS === 'web') {
    const stored = localStorage.getItem(`${WEB_STORAGE_KEY}_${userId}`);
    return stored ? parseDrafts(stored) : [];
  }

  const file = getDraftFile(userId);
  return file.exists ? parseDrafts(await file.text()) : [];
}

async function writeDrafts(userId, drafts) {
  const serializedDrafts = JSON.stringify(drafts);
  if (Platform.OS === 'web') {
    localStorage.setItem(`${WEB_STORAGE_KEY}_${userId}`, serializedDrafts);
    return;
  }

  getDraftFile(userId).write(serializedDrafts);
}

const marketplaceDraftService = {
  async getDrafts() {
    return readDrafts(await getOwnerId());
  },

  async getDraft(draftId) {
    const drafts = await readDrafts(await getOwnerId());
    return drafts.find((draft) => draft.id === String(draftId)) || null;
  },

  async saveDraft(draft, draftId) {
    const userId = await getOwnerId();
    const drafts = await readDrafts(userId);
    const id = draftId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const savedDraft = {
      ...draft,
      id: String(id),
      updatedAt: new Date().toISOString(),
    };
    const existingIndex = drafts.findIndex((item) => item.id === savedDraft.id);
    if (existingIndex === -1) {
      drafts.unshift(savedDraft);
    } else {
      drafts[existingIndex] = savedDraft;
    }
    await writeDrafts(userId, drafts);
    return savedDraft;
  },

  async deleteDraft(draftId) {
    const userId = await getOwnerId();
    const drafts = await readDrafts(userId);
    await writeDrafts(
      userId,
      drafts.filter((draft) => draft.id !== String(draftId))
    );
  },
};

export default marketplaceDraftService;

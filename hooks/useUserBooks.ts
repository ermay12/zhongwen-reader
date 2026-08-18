import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Book } from '@/types/book';

const USER_BOOK_IDS_KEY = '@zhongguo/userBookIds';
const USER_BOOK_PREFIX = '@zhongguo/userBook/';

interface UserBooksContextValue {
  userBooks: Book[];
  getBookById: (id: string) => Book | undefined;
  addBook: (book: Book) => Promise<void>;
  appendChapterId: (bookId: string, storyId: string) => Promise<void>;
  removeBook: (id: string) => Promise<string[]>;
  isLoaded: boolean;
}

const UserBooksContext = createContext<UserBooksContextValue | null>(null);

export function UserBooksProvider({ children }: { children: React.ReactNode }) {
  const [userBooks, setUserBooks] = useState<Book[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  // Mirror state into a ref so async callbacks can read the latest books
  // without depending on setState's updater being invoked synchronously.
  // Every mutation below commits through `commit`, which updates the ref first
  // and only then schedules the re-render.
  const userBooksRef = useRef<Book[]>([]);
  userBooksRef.current = userBooks;

  const commit = useCallback((next: Book[]) => {
    userBooksRef.current = next;
    setUserBooks(next);
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const idsJson = await AsyncStorage.getItem(USER_BOOK_IDS_KEY);
        const ids: string[] = idsJson ? JSON.parse(idsJson) : [];
        if (ids.length === 0) return;
        const keys = ids.map((id) => USER_BOOK_PREFIX + id);
        const pairs = await AsyncStorage.multiGet(keys);
        const loaded: Book[] = [];
        for (const [, value] of pairs) {
          if (!value) continue;
          try {
            loaded.push(JSON.parse(value) as Book);
          } catch (e) {
            console.error('Failed to parse user book', e);
          }
        }
        userBooksRef.current = loaded;
        setUserBooks(loaded);
      } catch (e) {
        console.error('Failed to load user books', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const persistIds = useCallback(async (books: Book[]) => {
    const ids = books.map((b) => b.id);
    await AsyncStorage.setItem(USER_BOOK_IDS_KEY, JSON.stringify(ids));
  }, []);

  const persistBook = useCallback(async (book: Book) => {
    await AsyncStorage.setItem(USER_BOOK_PREFIX + book.id, JSON.stringify(book));
  }, []);

  const addBook = useCallback(
    async (book: Book) => {
      await persistBook(book);
      const prev = userBooksRef.current;
      const existingIdx = prev.findIndex((b) => b.id === book.id);
      const next = existingIdx >= 0
        ? prev.map((b, i) => (i === existingIdx ? book : b))
        : [book, ...prev];
      commit(next);
      persistIds(next).catch((e) => console.error('Failed to persist book ids', e));
    },
    [commit, persistBook, persistIds],
  );

  const appendChapterId = useCallback(
    async (bookId: string, storyId: string) => {
      const target = userBooksRef.current.find((b) => b.id === bookId);
      if (!target) return;
      if (target.chapterStoryIds.includes(storyId)) return;
      const updated: Book = {
        ...target,
        chapterStoryIds: [...target.chapterStoryIds, storyId],
      };
      // Persist first so a crash mid-update can't leave us with an in-memory
      // chapter that's missing from disk on next launch.
      await persistBook(updated);
      commit(userBooksRef.current.map((b) => (b.id === bookId ? updated : b)));
    },
    [commit, persistBook],
  );

  const removeBook = useCallback(
    async (id: string): Promise<string[]> => {
      // Read from the ref, not from inside a setState updater: React runs the
      // updater during the next render, so anything captured there is still
      // empty by the time this function returns — which would orphan every
      // chapter story the caller is supposed to delete.
      const target = userBooksRef.current.find((b) => b.id === id);
      const removedChapterIds = target ? [...target.chapterStoryIds] : [];
      const next = userBooksRef.current.filter((b) => b.id !== id);
      commit(next);
      persistIds(next).catch((e) => console.error('Failed to persist book ids', e));
      await AsyncStorage.removeItem(USER_BOOK_PREFIX + id);
      return removedChapterIds;
    },
    [commit, persistIds],
  );

  const getBookById = useCallback(
    (id: string) => userBooks.find((b) => b.id === id),
    [userBooks],
  );

  const value: UserBooksContextValue = {
    userBooks,
    getBookById,
    addBook,
    appendChapterId,
    removeBook,
    isLoaded,
  };

  return React.createElement(UserBooksContext.Provider, { value }, children);
}

export function useUserBooks(): UserBooksContextValue {
  const context = useContext(UserBooksContext);
  if (!context) {
    throw new Error('useUserBooks must be used within a UserBooksProvider');
  }
  return context;
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
      setUserBooks((prev) => {
        const existingIdx = prev.findIndex((b) => b.id === book.id);
        const next = existingIdx >= 0
          ? prev.map((b, i) => (i === existingIdx ? book : b))
          : [book, ...prev];
        persistIds(next).catch((e) => console.error('Failed to persist book ids', e));
        return next;
      });
    },
    [persistBook, persistIds],
  );

  const appendChapterId = useCallback(
    async (bookId: string, storyId: string) => {
      let updated: Book | undefined;
      setUserBooks((prev) => {
        const next = prev.map((b) => {
          if (b.id !== bookId) return b;
          if (b.chapterStoryIds.includes(storyId)) {
            updated = b;
            return b;
          }
          updated = { ...b, chapterStoryIds: [...b.chapterStoryIds, storyId] };
          return updated;
        });
        return next;
      });
      if (updated) {
        await persistBook(updated);
      }
    },
    [persistBook],
  );

  const removeBook = useCallback(
    async (id: string): Promise<string[]> => {
      let removedChapterIds: string[] = [];
      setUserBooks((prev) => {
        const target = prev.find((b) => b.id === id);
        if (target) removedChapterIds = [...target.chapterStoryIds];
        const next = prev.filter((b) => b.id !== id);
        persistIds(next).catch((e) => console.error('Failed to persist book ids', e));
        return next;
      });
      await AsyncStorage.removeItem(USER_BOOK_PREFIX + id);
      return removedChapterIds;
    },
    [persistIds],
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

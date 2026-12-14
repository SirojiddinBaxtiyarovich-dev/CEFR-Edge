import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui';
import { loadLesson, metaById } from '@/grammar/catalog';
import { AcademyHome } from '@/grammar/components/AcademyHome';
import { LessonView } from '@/grammar/components/LessonView';
import { loadExercises, localStore, PASS_MARK, serverStore, type LessonProgress, type ProgressData } from '@/grammar/progress';
import type { Lesson, LessonExercises, Response } from '@/grammar/types';

// #/grammar → the Academy, #/grammar/<lesson-id> → one lesson
function readLessonId(): string | null {
  const m = window.location.hash.match(/^#\/?grammar\/([a-z0-9-]+)$/);
  return m ? m[1] : null;
}

function useLessonRoute(): [string | null, (id: string | null) => void] {
  const [id, setId] = useState<string | null>(readLessonId);
  useEffect(() => {
    const on = () => setId(readLessonId());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // Every move between the academy and a lesson (links, back button, typed URL) starts at the top
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('main')?.scrollTo(0, 0);
  }, [id]);
  const go = useCallback((next: string | null) => {
    window.location.hash = next ? `/grammar/${next}` : '/grammar';
  }, []);
  return [id, go];
}

function Problem({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center text-sm text-rose-800">
      <AlertTriangle className="mx-auto mb-2 h-6 w-6" />
      <p>{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-ghost mt-3"><RotateCcw className="h-4 w-4" /> Try again</button>
      )}
    </div>
  );
}

export function GrammarPage() {
  const { user } = useAuth();
  const store = user?.isDemo ? localStore : serverStore;
  const [lessonId, openLesson] = useLessonRoute();
  const [data, setData] = useState<ProgressData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [exercises, setExercises] = useState<LessonExercises | null>(null);
  const [exercisesError, setExercisesError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoadError(null);
    store.load().then(setData).catch((e: Error) => setLoadError(e.message || 'Could not load your grammar progress.'));
  }, [store]);
  useEffect(reload, [reload]);

  // Replace one lesson row with what the store returned
  const put = useCallback((row: LessonProgress) => {
    setData((d) => d && { ...d, lessons: [...d.lessons.filter((l) => l.lessonId !== row.lessonId), row] });
  }, []);
  const fail = useCallback((e: unknown) => setSaveError(e instanceof Error ? e.message : 'Could not save your progress.'), []);

  // Load the lesson and record that it was opened
  useEffect(() => {
    setLesson(null);
    setLessonError(null);
    setExercises(null);
    setExercisesError(null);
    setSaveError(null);
    if (!lessonId) return;
    if (!metaById.has(lessonId)) {
      setLessonError('This lesson does not exist. It may have been renamed.');
      return;
    }
    let live = true;
    loadLesson(lessonId)
      .then((l) => live && setLesson(l))
      .catch(() => live && setLessonError('Could not load this lesson.'));
    // The questions come from the server, which keeps their answers and marks every one
    loadExercises(lessonId)
      .then((x) => live && setExercises(x))
      .catch((e: Error) => live && setExercisesError(`The exercises could not be loaded: ${e.message || 'the server did not answer.'} Practice and the final test need a connection to the server.`));
    store.open(lessonId).then(put).catch(fail);
    return () => {
      live = false;
    };
  }, [lessonId, store, put, fail]);

  const progress = useMemo(() => data?.lessons.find((l) => l.lessonId === lessonId), [data, lessonId]);

  const onSection = useCallback((s: string) => {
    if (lessonId) store.open(lessonId, s).then(put).catch(fail);
  }, [lessonId, store, put, fail]);
  const onCheck = useCallback(async (exerciseId: string, response: Response, first: boolean) => {
    const res = await store.check(lessonId!, exerciseId, response, first);
    if (res.lesson) put(res.lesson);
    return res.verdict;
  }, [lessonId, store, put]);
  const onAssessment = useCallback(async (answers: Record<string, Response>) => {
    const res = await store.assessment(lessonId!, answers);
    put(res.lesson);
    // The history list changed too
    store.load().then(setData).catch(() => {});
    return res;
  }, [lessonId, store, put]);

  if (!user) return null;
  if (loadError) return <Problem text={loadError} onRetry={reload} />;

  if (lessonId) {
    if (lessonError) return <Problem text={lessonError} onRetry={() => openLesson(null)} />;
    if (!lesson || !data) return <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>;
    return (
      <>
        {saveError && (
          <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Your progress could not be saved: {saveError}
          </p>
        )}
        <LessonView
          key={lesson.meta.id}
          lesson={lesson}
          exercises={exercises}
          exercisesError={exercisesError}
          progress={progress}
          passMark={data.passMark ?? PASS_MARK}
          level={user.cefrLevel}
          onBack={() => {
            openLesson(null);
            reload();
          }}
          onOpenLesson={openLesson}
          onSection={onSection}
          onCheck={onCheck}
          onAssessment={onAssessment}
        />
      </>
    );
  }

  if (!data) return <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>;
  return <AcademyHome data={data} profileLevel={user.cefrLevel} isDemo={user.isDemo} onOpen={openLesson} />;
}

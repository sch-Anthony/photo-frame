import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";

type Photo = { id: number; blob: Blob; url: string };

// 넘김 간격(ms)
const INTERVAL = 20000;

// 저장소 열기
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("frame", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// 사진 전체 읽기
async function dbAll(): Promise<{ id: number; blob: Blob }[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction("photos").objectStore("photos").getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// 사진 저장
async function dbAdd(blob: Blob): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction("photos", "readwrite").objectStore("photos").add({ blob });
    r.onsuccess = () => resolve(r.result as number);
    r.onerror = () => reject(r.error);
  });
}

// 사진 삭제
async function dbDelete(id: number) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction("photos", "readwrite");
    t.objectStore("photos").delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

// 한 장의 전시 화면: 블러 배경 + 원본 비율 사진
function Slide({ photo, anim }: { photo: Photo; anim: string }) {
  return (
    <div className={"absolute inset-0 " + anim}>
      <img src={photo.url} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover blur-3xl" />
      <img src={photo.url} alt="" className="absolute inset-0 h-full w-full object-contain" />
    </div>
  );
}

export default function Home() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [show, setShow] = useState(false);
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<Photo | null>(null);
  const [dir, setDir] = useState(1);
  const [step, setStep] = useState(0);
  const [ui, setUi] = useState(true);
  const input = useRef<HTMLInputElement>(null);

  // 수동·자동 넘김 (d: 1 다음, -1 이전)
  const go = useCallback(
    (d: number) => {
      if (photos.length < 2) return;
      setPrev(photos[index % photos.length]);
      setDir(d);
      setIndex((index + d + photos.length) % photos.length);
      setStep((n) => n + 1);
    },
    [photos, index],
  );

  // 저장된 사진 불러오기
  useEffect(() => {
    dbAll().then((rows) => setPhotos(rows.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }))));
  }, []);

  // 자동 넘김
  useEffect(() => {
    if (!show || photos.length < 2) return;
    const t = setTimeout(() => go(1), INTERVAL);
    return () => clearTimeout(t);
  }, [show, photos.length, step, go]);

  // 화살표 표시: 움직임이 있을 때만 3초간
  useEffect(() => {
    if (!show) return;
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setUi(true);
      clearTimeout(t);
      t = setTimeout(() => setUi(false), 3000);
    };
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, [show]);

  // Esc·전체화면 해제 시 편집 모드 복귀
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exit();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    const onFs = () => !document.fullscreenElement && setShow(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [show, go]);

  // 사진 업로드
  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
    e.target.value = "";
    const added: Photo[] = [];
    for (const f of files) {
      const id = await dbAdd(f);
      added.push({ id, blob: f, url: URL.createObjectURL(f) });
    }
    setPhotos((p) => [...p, ...added]);
  }

  // 사진 삭제
  async function remove(p: Photo) {
    await dbDelete(p.id);
    URL.revokeObjectURL(p.url);
    setPhotos((list) => list.filter((x) => x.id !== p.id));
  }

  // 전시 모드 진입
  function enter() {
    setIndex(0);
    setPrev(null);
    setShow(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // 화면을 2초 이상 길게 누르면 편집 모드로 복귀
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const holdStart = () => {
    clearTimeout(hold.current);
    hold.current = setTimeout(exit, 2000);
  };
  const holdEnd = () => clearTimeout(hold.current);

  // 전시 모드 종료
  function exit() {
    setShow(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // 전시 모드 화면
  if (show && photos.length > 0) {
    const p = photos[index % photos.length];
    const arrow = "absolute top-1/2 z-10 -translate-y-1/2 border-2 border-white/25 bg-black/35 px-4 py-6 text-2xl font-bold text-white/45 transition-opacity hover:bg-black hover:text-white ";
    const vis = ui ? "opacity-100" : "pointer-events-none opacity-0";
    return (
      <div className={"fixed inset-0 overflow-hidden bg-black " + (ui ? "" : "cursor-none")} onPointerDown={holdStart} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd} onContextMenu={(e) => e.preventDefault()}>
        {prev && step > 0 && <Slide key={"o" + step} photo={prev} anim={dir > 0 ? "slide-out-left" : "slide-out-right"} />}
        <Slide key={"i" + step} photo={p} anim={step > 0 ? (dir > 0 ? "slide-in-right" : "slide-in-left") : ""} />
        {photos.length > 1 && (
          <>
            <button className={arrow + "left-4 " + vis} aria-label="이전" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(-1)}>
              &lt;
            </button>
            <button className={arrow + "right-4 " + vis} aria-label="다음" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(1)}>
              &gt;
            </button>
          </>
        )}
      </div>
    );
  }

  // 편집 모드 화면
  return (
    <main className="min-h-screen bg-white p-6 text-black" style={{ fontFamily: "inherit" }}>
      <div className="flex gap-3">
        <button className="border-2 border-black bg-white px-5 py-3 font-bold text-black hover:bg-black hover:text-white" onClick={() => input.current?.click()}>
          +
        </button>
        <button className="border-2 border-black bg-black px-5 py-3 font-bold text-white disabled:opacity-30" disabled={photos.length === 0} onClick={enter}>
          보기
        </button>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {photos.map((p) => (
          <li key={p.id} className="relative border-2 border-black">
            <img src={p.url} alt="" className="aspect-square w-full object-cover" />
            <button className="absolute right-0 top-0 border-b-2 border-l-2 border-black bg-white px-3 py-1 font-bold text-black hover:bg-black hover:text-white" onClick={() => remove(p)} aria-label="삭제">
              삭제
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

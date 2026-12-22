import { useEffect, useRef, useState, type ChangeEvent } from "react";

type Photo = { id: number; blob: Blob; url: string };

const INTERVAL = 20000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("frame", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbAll(): Promise<{ id: number; blob: Blob }[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction("photos").objectStore("photos").getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function dbAdd(blob: Blob): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction("photos", "readwrite").objectStore("photos").add({ blob });
    r.onsuccess = () => resolve(r.result as number);
    r.onerror = () => reject(r.error);
  });
}

async function dbDelete(id: number) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction("photos", "readwrite");
    t.objectStore("photos").delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export default function Home() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [show, setShow] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    dbAll().then((rows) => setPhotos(rows.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }))));
  }, []);

  useEffect(() => {
    if (!show || photos.length < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % photos.length), INTERVAL);
    return () => clearInterval(t);
  }, [show, photos.length]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exit();
    const onFs = () => !document.fullscreenElement && setShow(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [show]);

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

  async function remove(p: Photo) {
    await dbDelete(p.id);
    URL.revokeObjectURL(p.url);
    setPhotos((list) => list.filter((x) => x.id !== p.id));
  }

  function enter() {
    setIndex(0);
    setShow(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  function exit() {
    setShow(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  if (show && photos.length > 0) {
    const p = photos[index % photos.length];
    return (
      <div className="fixed inset-0 cursor-none overflow-hidden bg-black" onClick={exit}>
        <img src={p.url} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover blur-3xl" />
        <img src={p.url} alt="" className="absolute inset-0 h-full w-full object-contain" />
      </div>
    );
  }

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

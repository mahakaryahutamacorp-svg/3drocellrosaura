import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/source-sans-3/latin-400.css";
import "@fontsource/source-sans-3/latin-600.css";
import "./style.css";
import { createViewer, type ViewerFailure, type ViewName } from "./viewer";

const body = document.body;
const stage = document.querySelector<HTMLElement>("#panggung");
const overlay = document.querySelector<HTMLElement>("#overlay");
const overlayKicker = document.querySelector<HTMLElement>("#overlay-kicker");
const overlayTitle = document.querySelector<HTMLElement>("#overlay-title");
const overlayPercent = document.querySelector<HTMLElement>("#overlay-percent");
const bar = document.querySelector<HTMLElement>("#bar");
const barWrap = document.querySelector<HTMLElement>("#bar-wrap");
const retry = document.querySelector<HTMLButtonElement>("#retry");
const hint = document.querySelector<HTMLElement>("#hint");
const hintPointer = document.querySelector<HTMLElement>("#hint-pointer");
const obliqueButton = document.querySelector<HTMLButtonElement>("#oblique");
const topButton = document.querySelector<HTMLButtonElement>("#top");
const resetButton = document.querySelector<HTMLButtonElement>("#reset");
const announcer = document.querySelector<HTMLElement>("#announcer");
const more = document.querySelector<HTMLDetailsElement>("#more");
const canvas = document.querySelector<HTMLCanvasElement>("#viewport");

const coarse = window.matchMedia("(pointer: coarse)");
const desktop = window.matchMedia("(min-width: 960px)");

const failureCopy: Record<ViewerFailure, { kicker: string; title: string }> = {
  webgl: {
    kicker: "WebGL tidak tersedia",
    title: "Peramban ini tidak mendukung WebGL, sehingga model tiga dimensi tidak dapat ditampilkan.",
  },
  model: {
    kicker: "Model tidak dapat dimuat",
    title: "Berkas model tidak dapat dibuka. Muat ulang halaman untuk mencoba lagi.",
  },
  texture: {
    kicker: "Tekstur tidak dapat dimuat",
    title: "Tekstur marmer tidak dapat dibuka, sehingga warna model belum lengkap.",
  },
  context: {
    kicker: "Tampilan terputus",
    title: "Konteks WebGL terputus. Muat ulang halaman untuk menampilkan model lagi.",
  },
};

function pointerCopy(): { short: string; long: string } {
  if (coarse.matches) {
    return {
      short: "Satu jari memutar. Cubit untuk memperbesar.",
      long: "Satu jari memutar model. Cubit untuk memperbesar. Dua jari menggeser tampilan.",
    };
  }
  return {
    short: "Seret untuk memutar. Gulir untuk memperbesar.",
    long: "Seret untuk memutar. Gulir untuk memperbesar. Klik kanan untuk menggeser tampilan.",
  };
}

function paintHints(): void {
  const copy = pointerCopy();
  if (hint) {
    hint.textContent = copy.short;
  }
  if (hintPointer) {
    hintPointer.textContent = copy.long;
  }
}

function syncDetails(): void {
  if (more && desktop.matches) {
    more.open = true;
  }
}

function setPressed(view: ViewName | null): void {
  obliqueButton?.setAttribute("aria-pressed", view === "oblique" ? "true" : "false");
  topButton?.setAttribute("aria-pressed", view === "top" ? "true" : "false");
  if (view) {
    body.dataset.view = view;
  } else {
    delete body.dataset.view;
  }
}

function showFailure(failure: ViewerFailure): void {
  const copy = failureCopy[failure];
  body.dataset.state = "error";
  if (stage) {
    stage.setAttribute("aria-busy", "false");
  }
  if (overlay) {
    overlay.hidden = false;
    overlay.classList.remove("is-hidden");
  }
  if (overlayKicker) {
    overlayKicker.textContent = copy.kicker;
  }
  if (overlayTitle) {
    overlayTitle.textContent = copy.title;
  }
  if (barWrap) {
    barWrap.hidden = true;
  }
  if (overlayPercent) {
    overlayPercent.hidden = true;
  }
  if (retry) {
    retry.hidden = false;
    retry.focus();
  }
}

paintHints();
syncDetails();
coarse.addEventListener("change", paintHints);
desktop.addEventListener("change", syncDetails);

if (!canvas || !stage) {
  throw new Error("Tampilan tidak lengkap.");
}

const viewer = createViewer(canvas, {
  onProgress: (ratio) => {
    if (!bar || !overlayPercent || body.dataset.state === "error") {
      return;
    }
    if (ratio === null) {
      bar.style.width = "35%";
      overlayPercent.textContent = "Memuat…";
      return;
    }
    const percent = Math.round(ratio * 100);
    bar.style.width = `${percent}%`;
    overlayPercent.textContent = `${percent}%`;
  },
  onReady: () => {
    body.dataset.state = "ready";
    stage.setAttribute("aria-busy", "false");
    if (overlayTitle) {
      overlayTitle.textContent = "Model siap";
    }
    overlay?.classList.add("is-hidden");
    window.setTimeout(() => {
      if (body.dataset.state === "ready" && overlay) {
        overlay.hidden = true;
      }
    }, prefersReduced() ? 0 : 420);
  },
  onError: showFailure,
  onInteract: () => {
    setPressed(null);
  },
  onView: (view) => {
    setPressed(view);
    if (announcer) {
      announcer.textContent = view === "top" ? "Pandangan atas" : "Pandangan miring";
    }
  },
});

function prefersReduced(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

resetButton?.addEventListener("click", () => viewer.setView("oblique"));
obliqueButton?.addEventListener("click", () => viewer.setView("oblique"));
topButton?.addEventListener("click", () => viewer.setView("top"));
retry?.addEventListener("click", () => window.location.reload());

window.addEventListener("pagehide", () => viewer.dispose());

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
const walkButton = document.querySelector<HTMLButtonElement>("#walk");
const obliqueButton = document.querySelector<HTMLButtonElement>("#oblique");
const topButton = document.querySelector<HTMLButtonElement>("#top");
const resetButton = document.querySelector<HTMLButtonElement>("#reset");
const hintMove = document.querySelector<HTMLElement>("#hint-move");
const joystick = document.querySelector<HTMLElement>("#joystick");
const joystickKnob = document.querySelector<HTMLElement>("#joystick-knob");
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

function paintHints(): void {
  const walking = body.dataset.view === "walk";
  if (coarse.matches) {
    if (hint) {
      hint.textContent = walking
        ? "Geser kenop di kiri bawah untuk berjalan."
        : "Seret untuk memutar. Cubit untuk memperbesar.";
    }
    if (hintMove) {
      hintMove.textContent = "Geser kenop di kiri bawah layar untuk menggerakkan avatar di dalam klinik.";
    }
    if (hintPointer) {
      hintPointer.textContent = "Seret untuk memutar model. Cubit dua jari untuk memperbesar.";
    }
    return;
  }
  if (hint) {
    hint.textContent = walking
      ? "Gunakan tombol W, A, S, D atau tombol panah untuk berjalan."
      : "Seret untuk memutar. Gulir untuk memperbesar.";
  }
  if (hintMove) {
    hintMove.textContent = "Gunakan tombol W, A, S, dan D, atau tombol panah, untuk berjalan di dalam klinik.";
  }
  if (hintPointer) {
    hintPointer.textContent = "Seret untuk memutar. Gulir untuk memperbesar. Klik kanan untuk menggeser tampilan.";
  }
}

function syncDetails(): void {
  if (more && desktop.matches) {
    more.open = true;
  }
}

function setPressed(view: ViewName | null): void {
  walkButton?.setAttribute("aria-pressed", view === "walk" ? "true" : "false");
  obliqueButton?.setAttribute("aria-pressed", view === "oblique" ? "true" : "false");
  topButton?.setAttribute("aria-pressed", view === "top" ? "true" : "false");
  if (view) {
    body.dataset.view = view;
  } else {
    delete body.dataset.view;
  }
  paintHints();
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
      announcer.textContent = view === "walk" ? "Mode jelajah" : view === "top" ? "Pandangan atas" : "Pandangan miring";
    }
  },
});

function bindJoystick(): void {
  if (!joystick || !joystickKnob) {
    return;
  }
  const move = (event: PointerEvent) => {
    const bounds = joystick.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    let offsetX = event.clientX - centerX;
    let offsetY = event.clientY - centerY;
    const limit = bounds.width * 0.32;
    const distance = Math.hypot(offsetX, offsetY) || 1;
    if (distance > limit) {
      offsetX = (offsetX / distance) * limit;
      offsetY = (offsetY / distance) * limit;
    }
    joystickKnob.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    viewer.setStick(offsetX / limit, -offsetY / limit);
  };
  const end = () => {
    joystickKnob.style.transform = "translate(0px, 0px)";
    viewer.setStick(0, 0);
  };
  joystick.addEventListener("pointerdown", (event) => {
    joystick.setPointerCapture(event.pointerId);
    move(event);
  });
  joystick.addEventListener("pointermove", (event) => {
    if (joystick.hasPointerCapture(event.pointerId)) {
      move(event);
    }
  });
  joystick.addEventListener("pointerup", end);
  joystick.addEventListener("pointercancel", end);
}

bindJoystick();

window.addEventListener("clinic-place", (event) => {
  const detail = (event as CustomEvent<{ x: number; z: number; yaw?: number; view?: ViewName }>).detail;
  viewer.placeAvatar(detail.x, detail.z, detail.yaw);
  if (detail.view) {
    viewer.setView(detail.view);
  }
});

Object.assign(window, {
  __clinic: {
    pose: () => viewer.getPose(),
    place: (x: number, z: number, yaw?: number) => viewer.placeAvatar(x, z, yaw),
    view: (view: ViewName) => viewer.setView(view),
  },
});

function prefersReduced(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

walkButton?.addEventListener("click", () => viewer.setView("walk"));
resetButton?.addEventListener("click", () => viewer.resetTour());
obliqueButton?.addEventListener("click", () => viewer.setView("oblique"));
topButton?.addEventListener("click", () => viewer.setView("top"));
retry?.addEventListener("click", () => window.location.reload());

window.addEventListener("pagehide", (event) => {
  if (event.persisted) {
    return;
  }
  viewer.dispose();
});

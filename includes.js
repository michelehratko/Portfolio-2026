const sidebar = document.querySelector("#sidebar-placeholder");
const includeScript = document.currentScript;

function updateActiveProjectLink(url) {
  const activePath = new URL(url, window.location.href).pathname;

  document.querySelectorAll(".project-row[data-project-path]").forEach((link) => {
    link.classList.toggle("is-active", new URL(link.href).pathname === activePath);
  });
}

fetch(new URL("sidebar.html", includeScript.src))
  .then((response) => response.text())
  .then((html) => {
    sidebar.innerHTML = html;

    // Resolve shared navigation from this script's location so it works on
    // both the home page and nested project pages.
    const sidebarLinks = [
      { selector: '.name-link[href="index.html"]', path: 'index.html' },
      { selector: '.nav-link.work-link[href="index.html"]', path: 'index.html' },
      { selector: '.nav-link[href="project-pages/play.html"]', path: 'project-pages/play.html' },
      { selector: '.nav-link[href="project-pages/about.html"]', path: 'project-pages/about.html' }
    ];

    sidebarLinks.forEach(({ selector, path }) => {
      sidebar.querySelectorAll(selector).forEach((link) => {
        link.href = new URL(path, includeScript.src).href;
      });
    });

    sidebar.querySelectorAll("[data-project-path]").forEach((link) => {
      link.href = new URL(link.dataset.projectPath, includeScript.src).href;
    });
    updateActiveProjectLink(window.location.href);

    // The network markup is part of the sidebar, so initialize it only after
    // the shared HTML has been added to the page.
    const networkScript = document.createElement("script");
    networkScript.src = new URL("script.js", includeScript.src);
    document.body.appendChild(networkScript);
  })
  .catch((error) => console.error("Could not load sidebar:", error));

const postcardOrigin = "https://michelehratko.github.io";

function sizePostcardGenerator() {
  const frame = document.querySelector("iframe.postcard-generator");
  if (!frame?.contentWindow) return;
  // The generator uses 60% of this value and caps the postcard at 640px.
  // Request the full preview in its two-column layout.
  const sideBySide = frame.clientWidth > 760;
  frame.contentWindow.postMessage({
    type: "postcard-embed-size",
    viewportHeight: sideBySide ? Math.ceil(640 / 0.6) : window.innerHeight
  }, postcardOrigin);
}

// Capture iframe loads on both direct visits and in-page navigation.
document.addEventListener("load", (event) => {
  if (event.target.matches?.("iframe.postcard-generator")) sizePostcardGenerator();
}, true);
window.addEventListener("resize", sizePostcardGenerator);

window.addEventListener("message", (event) => {
  if (event.origin !== postcardOrigin || event.data?.type !== "postcard-embed-height") return;
  const frame = document.querySelector("iframe.postcard-generator");
  const height = event.data.height;
  if (frame && event.source === frame.contentWindow && Number.isFinite(height) && height > 0) {
    frame.style.height = `${Math.ceil(height)}px`;
  }
});

function getAspectRatio(media) {
  const image = media.matches("img") ? media : media.querySelector("img");
  if (image?.naturalWidth && image.naturalHeight) {
    return image.naturalWidth / image.naturalHeight;
  }

  const video = media.matches("video") ? media : media.querySelector("video");
  if (video?.videoWidth && video.videoHeight) {
    return video.videoWidth / video.videoHeight;
  }

  return null;
}

function sizeCaseImageGrid(grid) {
  const mediaItems = [...grid.querySelectorAll(":scope > .case-media, :scope > img, :scope > video")];
  const ratios = mediaItems.map(getAspectRatio);

  if (ratios.length && ratios.every(Boolean)) {
    grid.style.setProperty(
      "--case-image-grid-columns",
      ratios.map((ratio) => `${ratio}fr`).join(" ")
    );
  }
}

function initializeCaseImageGrids(container = document) {
  container.querySelectorAll(".case-image-grid").forEach((grid) => {
    const mediaItems = [...grid.querySelectorAll(":scope > .case-media, :scope > img, :scope > video")];

    mediaItems.forEach((media) => {
      const file = media.matches("img, video") ? media : media.querySelector("img, video");
      if (!file) return;

      file.addEventListener("load", () => sizeCaseImageGrid(grid), { once: true });
      file.addEventListener("loadedmetadata", () => sizeCaseImageGrid(grid), { once: true });
    });

    sizeCaseImageGrid(grid);
  });
}

let stopCaseVideos;

function initializeCaseVideos(container = document) {
  stopCaseVideos?.();
  const videos = container.querySelectorAll("video[data-autoplay]");
  if (!videos.length) return;
  const visible = new Set();
  let preloadObserver;
  let observer;

  videos.forEach((video) => {
    video.muted = true;
    video.playsInline = true;
    video.preload = "none";
  });

  if (window.matchMedia("(min-width: 768px)").matches && "IntersectionObserver" in window) {
    preloadObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(({ target: video, isIntersecting }) => {
        if (!isIntersecting) return;

        video.preload = "auto";
        // Calling load() here would cancel a pending play() request.
        observer.unobserve(video);
      });
    }, { rootMargin: "1000px 0px" });

    videos.forEach((video) => preloadObserver.observe(video));
  }

  const playVideo = async (video, retry = true) => {
    if (document.hidden || !visible.has(video) || !video.paused || video.controls) return;
    try {
      await video.play();
    } catch (error) {
      if (!visible.has(video) || document.hidden || !video.paused) return;
      if (retry && error.name === "AbortError") {
        requestAnimationFrame(() => playVideo(video, false));
      } else {
        video.controls = true;
      }
    }
  };

  const resumeVideos = () => visible.forEach(video => playVideo(video));
  document.addEventListener("visibilitychange", resumeVideos);
  window.addEventListener("pageshow", resumeVideos);
  stopCaseVideos = () => {
    observer?.disconnect();
    preloadObserver?.disconnect();
    document.removeEventListener("visibilitychange", resumeVideos);
    window.removeEventListener("pageshow", resumeVideos);
    visible.forEach(video => video.pause());
    visible.clear();
    stopCaseVideos = undefined;
  };

  if (!("IntersectionObserver" in window)) {
    videos.forEach(video => visible.add(video));
    resumeVideos();
    return;
  }

  observer = new IntersectionObserver((entries) => {
    entries.forEach(({ target: video, isIntersecting }) => {
      if (isIntersecting) {
        visible.add(video);
        playVideo(video);
      } else {
        visible.delete(video);
        video.pause();
      }
    });
  });

  videos.forEach((video) => observer.observe(video));
}

async function navigatePortfolioPage(url, { updateHistory = true } = {}) {
  const destination = new URL(url, window.location.href);

  if (destination.origin === window.location.origin &&
      destination.pathname === window.location.pathname &&
      destination.search === window.location.search) {
    window.scrollTo(0, 0);
    return;
  }

  const response = await fetch(destination.href);

  if (!response.ok) throw new Error(`Could not load ${destination.pathname}`);

  const documentFragment = new DOMParser().parseFromString(await response.text(), "text/html");
  const nextProjects = documentFragment.querySelector("main .projects");
  const currentProjects = document.querySelector("main .projects");

  if (!nextProjects || !currentProjects) {
    window.location.href = destination.href;
    return;
  }

  // Resolve case-study media against the page it came from before inserting it.
  nextProjects.querySelectorAll("[src], [poster]").forEach((element) => {
    ["src", "poster"].forEach((attribute) => {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, new URL(value, destination).href);
    });
  });

  currentProjects.replaceWith(nextProjects);
  document.title = documentFragment.title;

  const isProjectOrPlayPage = nextProjects.matches(".project-page") && nextProjects.querySelector(".case-title");
  window.dispatchEvent(new CustomEvent("portfolio:navigation-view", {
    detail: { list: Boolean(isProjectOrPlayPage) }
  }));

  if (updateHistory) history.pushState({}, "", destination.href);
  updateActiveProjectLink(destination.href);

  window.scrollTo(0, 0);
  initializeCaseImageGrids(nextProjects);
  initializeCaseVideos(nextProjects);
}

window.navigatePortfolioPage = navigatePortfolioPage;

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[href]");
  if (!link || event.defaultPrevented || event.button !== 0 || link.target || link.hasAttribute("download")) return;

  const destination = new URL(link.href, window.location.href);
  const isPortfolioPage = destination.origin === window.location.origin && destination.pathname.endsWith(".html");
  const isSamePage = destination.origin === window.location.origin &&
    destination.pathname === window.location.pathname &&
    destination.search === window.location.search;

  if (!isPortfolioPage || destination.hash || isSamePage) return;

  event.preventDefault();
  navigatePortfolioPage(destination.href).catch(() => {
    window.location.href = destination.href;
  });
});

window.addEventListener("popstate", () => {
  navigatePortfolioPage(window.location.href, { updateHistory: false }).catch(() => {
    window.location.reload();
  });
});

window.addEventListener("DOMContentLoaded", () => {
  initializeCaseImageGrids();
  initializeCaseVideos();
});


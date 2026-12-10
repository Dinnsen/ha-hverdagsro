// A stand-in for an icon pack (a dashboard resource that puts itself in window.customIcons).
window.customIcons = window.customIcons || {};
window.customIcons.tst = { getIcon: async (name) => (name === "speaker" ? { path: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm5 8a5 5 0 1 0 0 10a5 5 0 0 0 0-10z", viewBox: "0 0 24 24" } : null) };

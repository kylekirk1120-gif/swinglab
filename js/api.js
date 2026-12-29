// Everything the page uses from the modules, in one place (index.html loads this as window.SwingAI).
export { analyzeSwing, rebuildThumbs, buildStills, regrade, scanSession, liveTracker } from './pose.js';
export { ENGINE_VERSION, PHASES, drawPose, nearestFrame, checkFraming, compareSwings, ghostPose, matchTime, handPath, clipSpeedWarning } from './swing-analysis.js';
export { CHECKS } from './checks.js';
export { FAULTS, MISSES, missCauses, sided } from './faults.js';
export { faultPicture, setupPicture } from './figures.js';
export { frequentFaults, practiceStreak, monthReport, focusFault, faultResults } from './history.js';
export { createSwingWatcher, createFramingGuide } from './live-swing.js';
export { sidesOf } from './geometry.js';

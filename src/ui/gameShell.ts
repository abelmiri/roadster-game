import { CAR_MODELS } from '../game/carModels';
import { ALL_CAR_PAINTS } from '../game/carPaint';
import { CAR_UPGRADE_IDS, MAX_CAR_UPGRADE, type CarUpgradeId } from '../game/carUpgrades';
import { carGarageIcon } from '../game/carGarageIcon';
import { DISTANCE_COIN_REWARDS, DISTANCE_REWARD_INTERVAL, DISTANCE_REWARDS_PER_INTERVAL } from '../game/coinRewards';
import { weaponIcon } from '../game/weaponIcon';
import { MAX_WEAPON_UPGRADE, WEAPONS } from '../game/weapons';
import type { MessageKey } from '../i18n';
import { shopBadge, shopStateIcon } from '../shopState';
import { touchIcon } from '../touchIcons';

export const carUpgradeNames: Record<CarUpgradeId, MessageKey> = { armor:'carArmor', 'boost-reserve':'carBoostReserve', 'boost-power':'carBoostPower' };

export const gameShellMarkup = `
  <div id="game-shell" class="game-shell">
    <div id="scene" class="scene"></div>
    <div class="vignette" aria-hidden="true"></div>
    ${import.meta.env.DEV ? '<div id="fps-counter" class="fps-counter" aria-hidden="true" lang="en" dir="ltr">-- FPS</div>' : ''}
    <header class="topbar">
      <div class="brand"><img class="brand-mark app-icon" src="/icons/icon-192.png" width="32" height="32" alt="" /><span data-i18n="brand"></span><span class="brand-edition" data-i18n="edition"></span></div>
      <div class="topbar-tools">
        <div id="topbar-hud" class="hud" aria-live="off">
          <div class="hud-stat"><span id="distance-title" class="hud-label" data-i18n="distance"></span><strong id="distance"></strong></div>
          <div class="hud-divider"></div>
          <div class="hud-stat"><span class="hud-label" data-i18n="best"></span><strong id="best"></strong><small id="best-player" class="best-player"></small></div>
          <button id="pause-button" class="icon-button" type="button"><span class="button-icon" aria-hidden="true"><svg class="pause-icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false"><g class="pause-bars"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></g><path class="resume-triangle" d="m8 4 12 8-12 8Z"/></svg></span></button>
          <button id="mobile-settings-button" class="icon-button mobile-settings-button" type="button" aria-haspopup="dialog" aria-controls="mobile-settings-dialog" aria-expanded="false" hidden><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></span></button>
        </div>
        <div id="settings-controls" class="settings-controls">
          <button id="missions-button" class="icon-button" type="button" aria-haspopup="dialog" aria-controls="missions-dialog" aria-expanded="false"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12l2 2 5-4M8 18h7"/></svg></span></button>
          <button id="map-button" class="icon-button" type="button" aria-haspopup="dialog" aria-controls="map-dialog" aria-expanded="false"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M3 12h18"/></svg></span></button>
          <button id="touch-layout-button" class="icon-button touch-layout-button" type="button" aria-controls="touch-layout-editor" aria-expanded="false"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg></span></button>
          <button id="armory-button" class="icon-button armory-button" type="button" aria-haspopup="dialog" aria-expanded="false"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 8h9v7H4zM13 10h8v3h-8M7 15v4m-4 0h12M6 6h5"/></svg></span></button>
          <button id="sound-button" class="icon-button sound-button" type="button" aria-pressed="true"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M11 4 6 8H3v8h3l5 4Z"/><path class="sound-waves" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="sound-slash" d="m15 9 6 6m0-6-6 6"/></svg></span></button>
          <button id="music-button" class="icon-button music-button" type="button" aria-pressed="true"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path class="music-slash" d="m3 3 18 18"/></svg></span></button>
          <button id="low-graphics-button" class="icon-button low-graphics-button" type="button" aria-pressed="false"><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4m-3-10 3 3 3-3m-3 3V7"/></svg></span></button>
          <button id="language-button" class="language-button" type="button"><span id="language-en" lang="en" dir="ltr">EN</span><span class="language-separator" aria-hidden="true">/</span><span id="language-fa" lang="fa" dir="rtl">فارسی</span></button>
        </div>
      </div>
    </header>
          <button id="fullscreen-button" class="icon-button fullscreen-button" type="button" aria-pressed="false" hidden><span class="button-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path class="fullscreen-enter" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path class="fullscreen-exit" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg></span></button>
    <div id="fullscreen-help" class="fullscreen-help" role="status" hidden>
      <p id="fullscreen-help-message"></p>
      <button id="fullscreen-help-close" type="button" data-i18n="closeSettings"></button>
    </div>
    <div id="mobile-settings-dialog" class="mobile-settings-dialog" hidden>
      <button id="mobile-settings-backdrop" class="mobile-settings-backdrop" type="button" aria-label="Close settings"></button>
      <section class="mobile-settings-card" role="dialog" aria-modal="true" aria-labelledby="mobile-settings-title">
        <div class="mobile-settings-heading">
          <div><span class="mobile-settings-eyebrow" data-i18n="mobileSettingsEyebrow"></span><h2 id="mobile-settings-title" data-i18n="mobileSettingsTitle"></h2></div>
          <button id="mobile-settings-close" class="mobile-settings-close" type="button" data-i18n="closeSettings"></button>
        </div>
        <p class="mobile-settings-hint" data-i18n="mobileSettingsHint"></p>
        <div id="mobile-settings-actions" class="mobile-settings-actions"></div>
      </section>
    </div>
    <section id="lan-hud" class="lan-hud" aria-label="Nearby race" hidden>
      <div class="lan-hud-heading"><div><strong id="lan-finish-distance"></strong><span id="lan-clock"></span></div><button id="lan-leave" type="button" data-i18n="lanLeave"></button></div>
      <ol id="lan-standing" class="lan-player-list"></ol>
    </section>
    <div id="lan-race-notice" class="lan-race-notice" role="status" hidden></div>
    <div id="distance-rewards" class="distance-rewards">
      <div class="distance-reward-heading"><span id="distance-reward-next"></span><strong id="distance-reward-earned"></strong></div>
      <div id="distance-reward-meter" class="distance-reward-track" role="progressbar" aria-valuemin="0" aria-valuemax="${DISTANCE_REWARD_INTERVAL}"><span id="distance-reward-fill"></span>${DISTANCE_COIN_REWARDS.slice(0,DISTANCE_REWARDS_PER_INTERVAL).map((reward,index)=>`<i id="distance-reward-mark-${index}" class="distance-reward-mark" style="left:${reward.distance/DISTANCE_REWARD_INTERVAL*100}%" aria-hidden="true"></i>`).join('')}</div>
    </div>
    <div class="district-tag"><span class="district-dot"></span><span id="district"></span></div>
    <div id="pursuit-glow" class="pursuit-glow" aria-hidden="true"></div>
    <div id="impact-flash" class="impact-flash" aria-hidden="true"></div>
    <div id="challenge-hint" class="challenge-hint" role="status"></div>
    <div id="xp-toast" class="xp-toast" role="status"></div>
    <div id="coin-toast" class="coin-toast" role="status" hidden></div>
    <div id="box-toast" class="box-toast" role="status" hidden></div>
    <div id="mission-toast" class="mission-toast" role="status" hidden></div>
    <button id="mission-tracker" class="mission-tracker" type="button" aria-haspopup="dialog" aria-controls="missions-dialog"><span data-i18n="missions"></span><strong id="mission-tracker-label"></strong><small id="mission-tracker-progress"></small></button>
    <div id="powerup-status" class="powerup-status"><span id="shield-status" hidden></span><span id="unlimited-boost-status" hidden></span></div>
    <div id="weapon-panel" class="weapon-panel">
      <div class="weapon-heading"><span id="weapon-name"></span><strong id="weapon-ammo" dir="ltr"></strong></div>
      <div id="ammo-meter" class="ammo-track" role="progressbar" aria-valuemin="0"><span id="ammo-fill"></span></div>
      <div class="weapon-status-row"><button id="weapon-aim" class="aim-button" type="button"><span id="weapon-direction"></span><kbd lang="en" dir="ltr">Q</kbd></button><span id="weapon-status" role="status"></span></div>
    </div>
    <div class="bottom-hud">
      <div class="progress-stack">
      <div class="resources-panel">
        <div id="health-panel" class="health-panel"><div class="boost-heading"><span data-i18n="health"></span><span id="health-value"></span></div><div id="health-meter" class="health-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div id="health-trail" class="health-trail" aria-hidden="true"></div><div id="health-fill" class="health-fill"></div></div></div>
        <div id="boost-panel" class="boost-panel"><div class="boost-heading"><span data-i18n="boostReserve"></span><span id="boost-value"></span></div><div id="boost-meter" class="boost-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div id="boost-fill" class="boost-fill"></div></div></div>
      </div>
      <div class="experience-panel"><div><span id="xp-level"></span><strong id="xp-total"></strong></div><div id="xp-meter" class="xp-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span id="xp-fill"></span></div><button id="coin-wallet-button" class="coin-wallet" type="button" aria-haspopup="dialog" aria-controls="coin-dialog" aria-expanded="false"><span class="coin-symbol" aria-hidden="true">●</span><span data-i18n="coins"></span><strong id="coin-total"></strong></button></div>
      </div>
      <div class="speed-panel"><span data-i18n="speed"></span><strong id="speed"></strong><small data-i18n="speedUnit"></small></div>
    </div>
    <div class="keyboard-guide" aria-hidden="true"><span><kbd lang="en" dir="ltr" data-i18n="spaceKey"></kbd><span data-i18n="jumpGuide"></span></span><span><kbd lang="en" dir="ltr">↓</kbd><span data-i18n="suction"></span></span><span><kbd lang="en" dir="ltr" data-i18n="shiftKey"></kbd><span data-i18n="airBoost"></span></span><span><kbd lang="en" dir="ltr">← / →</kbd><span data-i18n="turnWeapon"></span></span><span><kbd lang="en" dir="ltr">F</kbd><span data-i18n="fire"></span></span><span><kbd lang="en" dir="ltr">1–8</kbd><span data-i18n="selectWeapon"></span></span><span><kbd lang="en" dir="ltr">G</kbd><span data-i18n="armory"></span></span><span><kbd lang="en" dir="ltr">Z / X</kbd><span data-i18n="airJets"></span></span></div>
    <div id="touch-controls" class="touch-controls">
      <button id="touch-fire" class="touch-button touch-fire" type="button"><svg class="touch-meter" viewBox="0 0 100 100" aria-hidden="true"><circle class="touch-meter-track" cx="50" cy="50" r="46"/><circle id="touch-ammo-ring" class="touch-meter-fill" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg><span class="touch-button-content">${touchIcon('fire')}<span class="touch-meter-value" id="touch-ammo-value" aria-hidden="true"></span><span class="touch-meter-label" data-i18n="fire"></span></span></button>
      <button id="touch-suction" class="touch-button touch-suction" type="button"><span class="touch-button-content">${touchIcon('suction')}<span data-i18n="suction"></span></span></button>
      <button id="touch-aim" class="touch-button touch-aim" type="button"><span class="touch-button-content">${touchIcon('aim')}</span></button>
      <button id="touch-boost" class="touch-button touch-boost" type="button"><svg class="touch-meter" viewBox="0 0 100 100" aria-hidden="true"><circle class="touch-meter-track" cx="50" cy="50" r="46"/><circle id="touch-boost-ring" class="touch-meter-fill" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg><span class="touch-button-content">${touchIcon('boost')}<span class="touch-meter-value" id="touch-boost-value" aria-hidden="true"></span><span class="touch-meter-label" data-i18n="boost"></span></span></button>
      <button id="touch-front-jet" class="touch-button touch-front-jet" type="button"><span class="touch-button-content">${touchIcon('front-jet')}<span data-i18n="frontJet"></span></span></button>
      <button id="touch-rear-jet" class="touch-button touch-rear-jet" type="button"><span class="touch-button-content">${touchIcon('rear-jet')}<span data-i18n="rearJet"></span></span></button>
      <button id="touch-jump" class="touch-button touch-jump" type="button"><span class="touch-button-content">${touchIcon('jump')}<span data-i18n="jump"></span></span></button>
    </div>
    <div id="touch-layout-editor" class="touch-layout-editor" role="region" aria-labelledby="touch-layout-title" hidden>
      <div class="touch-layout-heading"><strong id="touch-layout-title" data-i18n="touchLayout"></strong><span data-i18n="touchLayoutHelp"></span></div>
      <div class="touch-layout-options">
        <label><span data-i18n="touchControl"></span><select id="touch-layout-control"><option value="jump" data-i18n="jump"></option><option value="fire" data-i18n="fire"></option><option value="boost" data-i18n="boost"></option><option value="aim" data-i18n="touchAim"></option><option value="suction" data-i18n="suction"></option><option value="front-jet" data-i18n="frontJet"></option><option value="rear-jet" data-i18n="rearJet"></option></select></label>
        <label class="touch-layout-sizing"><span data-i18n="touchSize"></span><input id="touch-layout-size" type="range" min="44" max="128" step="1" /><output id="touch-layout-size-value" for="touch-layout-size"></output></label>
        <button id="touch-layout-visibility" class="touch-layout-visibility" type="button" aria-pressed="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="touch-visibility-slash" d="m3 3 18 18"/></svg><span id="touch-layout-visibility-status"></span></button>
        <button id="touch-layout-reset" type="button" data-i18n="touchLayoutReset"></button>
        <button id="touch-layout-cancel" type="button" data-i18n="touchLayoutCancel"></button>
        <button id="touch-layout-save" class="touch-layout-save" type="button" data-i18n="touchLayoutSave"></button>
      </div>
    </div>
    <div id="armory" class="armory" role="dialog" aria-modal="true" aria-labelledby="armory-title" hidden>
      <div class="armory-card">
        <div class="armory-heading"><div><span class="eyebrow" data-i18n="armory"></span><h2 id="armory-title" data-i18n="armoryTitle"></h2></div><button id="armory-close" class="armory-close" type="button" data-i18n="closeArmory"></button></div>
        <div id="armory-tabs" class="armory-tabs" role="tablist">
          <button id="armory-tab-weapons" type="button" role="tab" aria-controls="weapons-pane" aria-selected="true" data-i18n="weaponsTab"></button>
          <button id="armory-tab-car" type="button" role="tab" aria-controls="car-pane" aria-selected="false" tabindex="-1" data-i18n="carTab"></button>
        </div>
        <button id="armory-wallet-button" class="armory-wallet" type="button" aria-haspopup="dialog" aria-controls="coin-dialog" aria-expanded="false"><span class="coin-symbol" aria-hidden="true">●</span><span data-i18n="coinBalance"></span><strong id="armory-coins"></strong><span class="coin-info-label" data-i18n="coinDetails"></span></button>
        <div class="shop-legend"><span class="shop-legend-item" data-shop-state="locked">${shopStateIcon('locked')}<span data-i18n="shopLegendLocked"></span></span><span class="shop-legend-item" data-shop-state="available">${shopStateIcon('available')}<span data-i18n="shopAvailable"></span></span><span class="shop-legend-item" data-shop-state="owned">${shopStateIcon('owned')}<span data-i18n="shopOwned"></span></span></div>
        <section id="weapons-pane" role="tabpanel" aria-labelledby="armory-tab-weapons">
        <p class="armory-description" data-i18n="armoryDescription"></p>
        <p class="armory-help" data-i18n="armoryHelp"></p>
        <p class="armory-coin-help" data-i18n="coinHelp"></p>
        <p class="armory-upgrade-help" data-i18n="weaponUpgradeHelp"></p>
        <div class="weapon-grid">${WEAPONS.map((spec, index) => `<div class="weapon-slot"><button id="equip-${spec.id}" class="weapon-card" type="button" aria-pressed="false">
          <span class="weapon-card-index" dir="ltr">0${index + 1}</span>${shopBadge(`weapon-shop-${spec.id}`)}${weaponIcon(spec.id)}
          <strong data-i18n="weapon${index}"></strong><small class="weapon-english" lang="en" dir="ltr">${spec.name}</small>
          <span class="weapon-power" aria-hidden="true">${Array.from({ length: 6 }, (_, dot) => `<i${dot < spec.power ? ' class="is-filled"' : ''}></i>`).join('')}</span>
          <span id="weapon-stats-${spec.id}" class="weapon-stats"></span><span id="weapon-price-${spec.id}" class="weapon-price"></span><span id="weapon-requirement-${spec.id}" class="weapon-requirement"></span><span id="weapon-unlock-${spec.id}" class="weapon-unlock"></span>
        </button><div id="weapon-upgrades-${spec.id}" class="weapon-upgrades" hidden>
          ${shopBadge(`weapon-upgrade-shop-${spec.id}`)}
          <div class="weapon-level-row"><span id="weapon-level-${spec.id}"></span><span class="upgrade-steps" aria-hidden="true">${Array.from({ length: MAX_WEAPON_UPGRADE }, (_, step) => `<i id="upgrade-step-${spec.id}-${step}"></i>`).join('')}</span></div>
          <p id="weapon-upgrade-preview-${spec.id}" class="weapon-upgrade-preview"></p>
          <button id="upgrade-${spec.id}" class="weapon-upgrade-button" type="button"><span id="upgrade-icon-${spec.id}" class="shop-action-icon" aria-hidden="true"></span><span id="upgrade-label-${spec.id}"></span></button>
        </div></div>`).join('')}</div>
        <p class="armory-note" data-i18n="armoryAmmoNote"></p>
        </section>
        <section id="car-pane" role="tabpanel" aria-labelledby="armory-tab-car" hidden>
          <div class="garage-model-heading"><h3 data-i18n="carCollection"></h3><p data-i18n="carSelectionHelp"></p></div>
          <div class="garage-models" role="group" aria-labelledby="car-collection-label"><span id="car-collection-label" class="sr-only" data-i18n="carCollection"></span>${CAR_MODELS.map(model => `<button id="vehicle-${model.id}" class="garage-model" type="button" aria-pressed="false">${shopBadge(`vehicle-shop-${model.id}`)}<span id="vehicle-preview-${model.id}" class="garage-model-preview" aria-hidden="true">${carGarageIcon(0, 'white', model.id)}</span><strong id="vehicle-name-${model.id}"></strong><span class="garage-model-english" lang="en" dir="ltr">${model.name}</span><small id="vehicle-state-${model.id}"></small></button>`).join('')}</div>
          <div class="garage-vehicle"><div id="garage-car-preview" class="garage-car-preview" role="img">${carGarageIcon(0)}</div><h3 id="garage-car-name"></h3><p id="garage-car-description"></p><p id="garage-car-summary"></p></div>
          <section class="garage-paints" aria-labelledby="car-paints-title"><div class="paint-heading"><h3 id="car-paints-title" data-i18n="carPaints"></h3><p data-i18n="carPaintHelp"></p></div><div class="paint-grid">${ALL_CAR_PAINTS.map(paint => `<button id="paint-${paint.id}" class="paint-swatch" type="button" aria-pressed="false" style="--paint:${paint.color}">${shopBadge(`paint-shop-${paint.id}`)}<span class="paint-chip" aria-hidden="true"></span><span data-i18n="paint${paint.id[0].toUpperCase() + paint.id.slice(1)}"></span><small id="paint-state-${paint.id}"></small></button>`).join('')}</div><p id="paint-feedback" class="paint-feedback" role="status"></p></section>
          <p class="garage-shared-upgrades" data-i18n="carSharedUpgrades"></p>
          <div class="car-upgrade-grid">${CAR_UPGRADE_IDS.map(id=>`<article id="car-upgrade-card-${id}" class="car-upgrade-card">
            ${shopBadge(`car-upgrade-shop-${id}`)}
            <h3 data-i18n="${carUpgradeNames[id]}"></h3><div class="weapon-level-row"><span id="car-level-${id}"></span><span class="upgrade-steps" aria-hidden="true">${Array.from({length:MAX_CAR_UPGRADE},(_,step)=>`<i id="car-upgrade-step-${id}-${step}"></i>`).join('')}</span></div>
            <p id="car-current-${id}" class="car-current-stats"></p><p id="car-next-${id}" class="car-next-stats"></p><p id="car-requirement-${id}" class="car-level-requirement"></p><button id="upgrade-car-${id}" class="weapon-upgrade-button" type="button"><span id="upgrade-car-icon-${id}" class="shop-action-icon" aria-hidden="true"></span><span id="upgrade-car-label-${id}"></span></button>
          </article>`).join('')}</div>
          <p class="garage-help" data-i18n="carUpgradeHelp"></p>
        </section>
      </div>
    </div>
    <div id="overlay" class="overlay is-visible">
      <div class="intro-grid" aria-hidden="true"></div>
      <div class="menu-layout">
      <div class="overlay-card">
        <span id="eyebrow" class="eyebrow"></span>
        <h1 id="overlay-title"></h1>
        <p id="overlay-description" class="overlay-description"></p>
        <div class="menu-stats-row">
          <div class="menu-player-score"><span class="menu-stat-icon" aria-hidden="true">★</span><span class="menu-stat-label" data-i18n="playerScore"></span><strong id="menu-player-score"></strong></div>
          <button id="menu-wallet-button" class="menu-coin-wallet" type="button" aria-haspopup="dialog" aria-controls="coin-dialog" aria-expanded="false"><span class="coin-symbol" aria-hidden="true">●</span><span class="menu-stat-label" data-i18n="coinBalance"></span><strong id="menu-coins"></strong><span class="coin-info-label" data-i18n="coinDetails"></span></button>
          <button id="menu-missions-button" class="menu-missions-button" type="button" aria-haspopup="dialog" aria-controls="missions-dialog" aria-expanded="false"><span class="menu-stat-icon" aria-hidden="true">☷</span><span class="menu-stat-label" data-i18n="missions"></span><strong id="menu-missions-progress"></strong><strong id="menu-missions-number" aria-hidden="true"></strong><span aria-hidden="true">↗</span></button>
        </div>
        <div id="overlay-controls" class="control-summary"><div><span data-number="1"></span><strong data-i18n="jump"></strong><small data-i18n="jumpSummary"></small></div><div><span data-number="2"></span><strong data-i18n="suction"></strong><small data-i18n="suctionSummary"></small></div><div><span data-number="3"></span><strong data-i18n="boost"></strong><small data-i18n="boostSummary"></small></div></div>
        <div class="menu-action-row">
          <button id="primary-button" class="primary-button" type="button"><span id="primary-label"></span><span class="button-arrow" aria-hidden="true">↗</span></button>
          <button id="restart-button" class="restart-button" type="button" hidden><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg><span id="restart-label"></span></button>
          <div class="menu-network-actions">
          <button id="account-button" class="account-button" type="button"><span class="account-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8.5" r="3.2" stroke="#a6f4df" stroke-width="1.35"/><path d="M5.8 19.2c.6-3.1 2.8-5 6.2-5s5.6 1.9 6.2 5" stroke="#a6f4df" stroke-width="1.35" stroke-linecap="round"/></svg></span><span id="account-button-label"></span></button>
          </div>
        </div>
        <button id="lan-presence" class="online-players-card" type="button" aria-haspopup="dialog" aria-controls="lan-dialog" aria-expanded="false" hidden>
          <span class="online-players-heading"><span class="online-players-dot" aria-hidden="true"></span><span data-i18n="onlinePlayers"></span><strong id="online-players-count"></strong></span>
          <span id="online-players-preview" class="online-players-preview" aria-hidden="true"></span>
        </button>
        <div class="menu-run-records">
          <div><span data-i18n="menuBestDistance"></span><strong id="menu-best-distance"></strong></div>
          <div><span data-i18n="menuLastDistance"></span><strong id="menu-last-distance"></strong></div>
        </div>
        <button id="watch-crash-button" class="watch-crash-button" type="button" data-i18n="watchCrash" hidden></button>
        <div id="overlay-foot" class="overlay-foot"></div>
        <footer class="app-credits">
          <a href="https://github.com/abelmiri" target="_blank" rel="noopener noreferrer" dir="ltr">© 2026 abelmiri</a>
          <a href="mailto:miri1888@gmail.com" dir="ltr">miri1888@gmail.com</a>
          <a href="/legal/index.html" target="_blank" rel="noopener noreferrer" data-i18n="legalCredits"></a>
        </footer>
      </div>
      <div class="menu-empty-column" aria-hidden="true"></div>
      <aside class="menu-keyboard-column" aria-labelledby="menu-keyboard-title">
        <strong id="menu-keyboard-title" data-i18n="keyboardControls"></strong>
        <div><kbd>SPACE</kbd><span data-i18n="jumpGuide"></span></div>
        <div><kbd>↓</kbd><span data-i18n="suction"></span></div>
        <div><kbd>SHIFT</kbd><span data-i18n="airBoost"></span></div>
        <div><kbd>← / →</kbd><span data-i18n="turnWeapon"></span></div>
        <div><kbd>F</kbd><span data-i18n="fire"></span></div>
        <div><kbd>1–8</kbd><span data-i18n="selectWeapon"></span></div>
        <div><kbd>G</kbd><span data-i18n="armory"></span></div>
        <div><kbd>Z / X</kbd><span data-i18n="airJets"></span></div>
      </aside>
      </div>
      <div class="overlay-side" aria-hidden="true"><span data-i18n="sideIndex"></span><span data-i18n="sideMotto"></span></div>
    </div>
    <button id="crash-menu-toggle" class="crash-menu-toggle" type="button" data-i18n="showCrashMenu" hidden></button>
    <button id="resume-countdown-ui" class="resume-countdown-ui" type="button" hidden>
      <span id="resume-countdown-label"></span><small data-i18n="cancelResumeCountdown"></small>
    </button>
    <div id="coin-dialog" class="coin-dialog" role="dialog" aria-modal="true" aria-labelledby="coin-dialog-title" hidden>
      <div class="coin-dialog-card">
        <div class="coin-dialog-heading"><div class="coin-dialog-bar"><button id="coin-guide-close" class="armory-close" type="button" data-i18n="coinGuideClose"></button><div class="coin-guide-balance"><span data-i18n="coinBalance"></span><strong id="coin-guide-balance"></strong><small data-i18n="coins"></small></div></div><div><span class="coin-eyebrow" data-i18n="coinGuideEyebrow"></span><h2 id="coin-dialog-title" data-i18n="coinGuideTitle"></h2><p class="coin-guide-intro" data-i18n="coinGuideIntro"></p></div></div>
        <div id="coin-guide-tabs" class="armory-tabs" role="tablist"><button id="coin-tab-earn" type="button" role="tab" aria-controls="coin-earn-pane" aria-selected="true" data-i18n="coinEarnTab"></button><button id="coin-tab-buy" type="button" role="tab" aria-controls="coin-buy-pane" aria-selected="false" tabindex="-1" data-i18n="coinBuyTab"></button></div>
        <section id="coin-earn-pane" role="tabpanel" aria-labelledby="coin-tab-earn">
          <div class="coin-milestone-guide"><div class="coin-route-heading"><span class="coin-guide-symbol" aria-hidden="true">↗</span><div><h3 data-i18n="coinMilestoneTitle"></h3><p data-i18n="coinMilestoneDescription"></p></div></div><div class="coin-milestone-grid">${DISTANCE_COIN_REWARDS.map((_,index)=>`<div id="coin-milestone-${index}" class="coin-milestone"><span id="coin-milestone-distance-${index}"></span><strong id="coin-milestone-value-${index}"></strong><small id="coin-milestone-xp-${index}" class="coin-milestone-xp"></small></div>`).join('')}</div></div>
          <div class="coin-method-grid">${[
            ['↗','coinDrivingTitle','coinDrivingDescription'],['↻','coinLoopTitle','coinLoopDescription'],
            ['⌖','coinPoliceTitle','coinPoliceDescription'],['★','coinRecordTitle','coinRecordDescription'],
            ['⟳','coinFlipTitle','coinFlipDescription'],
            ['◇','coinBoxTitle','coinBoxDescription'],
          ].map(([symbol,heading,copy])=>`<article class="coin-method"><span class="coin-guide-symbol" aria-hidden="true">${symbol}</span><h3 data-i18n="${heading}"></h3><p data-i18n="${copy}"></p><p class="coin-method-mobile" data-i18n="${copy}Mobile"></p></article>`).join('')}</div>
          <p class="coin-guide-note" data-i18n="coinXpNote"></p>
        </section>
        <section id="coin-buy-pane" class="coin-buy-pane" role="tabpanel" aria-labelledby="coin-tab-buy" hidden><span class="coin-buy-symbol" aria-hidden="true">${shopStateIcon('locked')}</span><h3 id="coin-buy-unavailable" data-i18n="coinBuyUnavailable"></h3><p data-i18n="coinBuyDescription"></p><button id="coin-back-earn" class="coin-back-earn" type="button" data-i18n="coinBackEarn"></button></section>
      </div>
    </div>
    <div id="missions-dialog" class="missions-dialog" role="dialog" aria-modal="true" aria-labelledby="missions-title" hidden>
      <div class="missions-card"><div class="missions-heading"><div><span class="eyebrow" data-i18n="missionEyebrow"></span><h2 id="missions-title" data-i18n="missionsTitle"></h2></div><button id="missions-close" class="armory-close" type="button" data-i18n="closeMissions"></button></div>
        <p class="missions-intro" data-i18n="missionsHelp"></p><div class="mission-summary"><strong id="missions-completed-count"></strong><strong id="missions-score"></strong><strong id="missions-coins"></strong></div>
        <div id="mission-tabs" class="armory-tabs" role="tablist">${['active','history','all'].map((tab,index)=>`<button id="mission-tab-${tab}" type="button" role="tab" aria-selected="${index===0}" aria-controls="mission-pane-${tab}" tabindex="${index===0?0:-1}" data-i18n="missionTab${tab[0].toUpperCase()+tab.slice(1)}"></button>`).join('')}</div>
        <section id="mission-pane-active" role="tabpanel" aria-labelledby="mission-tab-active"><div class="mission-active-grid">${Array.from({length:3},(_,index)=>`<article id="active-mission-${index}" class="mission-active-card"><span id="mission-scope-${index}" class="mission-scope"></span><h3 id="mission-title-${index}"></h3><p id="mission-description-${index}"></p><div class="mission-progress"><strong id="mission-progress-${index}"></strong><span id="mission-reward-${index}"></span></div><div id="mission-meter-${index}" class="mission-meter" role="progressbar" aria-valuemin="0"><span id="mission-fill-${index}"></span></div><small id="mission-best-${index}"></small><button id="mission-collect-${index}" class="mission-collect" type="button" hidden disabled data-i18n="missionCollect"></button></article>`).join('')}</div><p id="mission-empty" class="mission-empty"></p><p class="mission-rules" data-i18n="missionRules"></p></section>
        <section id="mission-pane-history" role="tabpanel" aria-labelledby="mission-tab-history" hidden><div id="mission-history" class="mission-list"></div><p id="mission-history-empty" class="mission-empty" data-i18n="missionHistoryEmpty"></p></section>
        <section id="mission-pane-all" role="tabpanel" aria-labelledby="mission-tab-all" hidden><div id="mission-catalog" class="mission-list"></div></section>
      </div>
    </div>
    <div id="map-dialog" class="missions-dialog map-dialog" role="dialog" aria-modal="true" aria-labelledby="map-title" hidden>
      <div class="missions-card map-card"><div class="missions-heading"><div><span class="eyebrow" data-i18n="mapEyebrow"></span><h2 id="map-title" data-i18n="mapTitle"></h2></div><button id="map-close" class="armory-close" type="button" data-i18n="closeMap"></button></div>
        <p class="missions-intro" data-i18n="mapHelp"></p>
        <div class="map-grid">${(['earth','moon'] as const).map(id => `
          <article id="map-option-${id}" class="map-option" data-map="${id}">
            <span id="map-badge-${id}" class="map-option-badge" hidden data-i18n="mapCurrentBadge"></span>
            <h3 data-i18n="map${id[0].toUpperCase()+id.slice(1)}Name"></h3>
            <p data-i18n="map${id[0].toUpperCase()+id.slice(1)}Description"></p>
            <ul class="map-option-stats">
              <li data-i18n="map${id[0].toUpperCase()+id.slice(1)}Gravity"></li>
              <li data-i18n="map${id[0].toUpperCase()+id.slice(1)}Terrain"></li>
            </ul>
            <button id="map-select-${id}" class="map-select" type="button" data-map="${id}"></button>
          </article>`).join('')}</div>
      </div>
    </div>
    <div id="purchase-dialog" class="purchase-dialog" role="dialog" aria-modal="true" aria-labelledby="purchase-title" aria-describedby="purchase-details" hidden><div class="purchase-card"><span class="eyebrow" data-i18n="purchaseEyebrow"></span><h2 id="purchase-title" data-i18n="purchaseTitle"></h2><div id="purchase-preview" class="purchase-preview" aria-hidden="true"></div><h3 id="purchase-name"></h3><p id="purchase-details"></p><p id="purchase-before" class="purchase-before"></p><p id="purchase-after" class="purchase-after"></p><dl class="purchase-costs"><div><dt data-i18n="purchaseCost"></dt><dd id="purchase-cost"></dd></div><div><dt data-i18n="coinBalance"></dt><dd id="purchase-balance"></dd></div><div><dt data-i18n="purchaseRemaining"></dt><dd id="purchase-remaining"></dd></div></dl><p id="purchase-error" class="purchase-error" role="alert" hidden data-i18n="purchaseChanged"></p><div class="purchase-actions"><button id="purchase-cancel" type="button" data-i18n="purchaseCancel"></button><button id="purchase-confirm" type="button" data-i18n="purchaseConfirm"></button></div></div></div>
    <div id="record-dialog" class="record-dialog" role="dialog" aria-modal="true" aria-labelledby="record-title" aria-describedby="record-description" hidden>
      <form id="record-form" class="record-card">
        <svg class="record-medal" viewBox="0 0 80 96" fill="none" aria-hidden="true"><path d="M20 5h17l12 36-16 7z" fill="#68b9ce"/><path d="M43 5h17L47 48l-16-7z" fill="#b1f3e2"/><circle cx="40" cy="59" r="29" fill="#edbd5f" stroke="#ffe5a1" stroke-width="4"/><path d="m40 40 5.5 11.5 12.5 2-9 8.8 2 12.7-11-6-11 6 2-12.7-9-8.8 12.5-2z" fill="#fff1c9"/></svg>
        <h2 id="record-title" data-i18n="newRecord"></h2>
        <strong id="record-distance" class="record-distance"></strong>
        <p id="record-bonus" class="record-bonus" hidden></p>
        <p id="record-description" data-i18n="recordDescription"></p>
        <label for="record-name" data-i18n="playerName"></label>
        <input id="record-name" type="text" name="playerName" autocomplete="nickname" maxlength="32" required aria-describedby="record-name-error" />
        <p id="record-name-error" class="record-name-error" role="alert" hidden data-i18n="recordNameRequired"></p>
        <button id="record-save" class="primary-button" type="submit" data-i18n="saveRecord"></button>
      </form>
    </div>
    <div id="lan-dialog" class="account-dialog lan-dialog" role="dialog" aria-modal="true" aria-labelledby="lan-title" hidden>
      <div class="account-card lan-card">
        <div class="account-heading"><h2 id="lan-title" data-i18n="lanTitle"></h2><button id="lan-close" type="button">×</button></div>
        <p id="lan-intro" data-i18n="lanIntro"></p>
        <div id="lan-discovery"><div id="lan-peers" class="lan-nearby-list"></div></div>
        <div id="lan-incoming" class="account-actions" hidden><button id="lan-accept" type="button" data-i18n="lanAccept"></button><button id="lan-decline" type="button" data-i18n="lanDecline"></button></div>
        <div id="lan-room" hidden>
          <label id="lan-distance-control"><span data-i18n="onlineDistance"></span><select id="lan-distance"><option value="1000">1000 m</option><option value="2000">2000 m</option><option value="5000">5000 m</option><option value="0" data-i18n="onlineEndless"></option></select></label><p id="lan-target"></p>
          <p id="lan-room-message" class="lan-room-message"></p>
          <ol id="lan-roster" class="lan-player-list"></ol>
          <div class="account-actions">
            <button id="lan-start" type="button" data-i18n="lanStart" hidden></button>
            <button id="lan-rematch" type="button" data-i18n="lanRematch" hidden></button>
            <button id="lan-lobby-leave" type="button" data-i18n="lanLeave"></button>
          </div>
        </div>
        <p id="lan-status" role="status"></p>
      </div>
    </div>
    <div id="account-dialog" class="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" hidden>
      <div class="account-card">
        <div class="account-heading"><h2 id="account-title"></h2><button id="account-close" type="button" aria-label="Close">×</button></div>
        <p id="account-description"></p><p id="account-status" role="status"></p>
        <div id="account-auth-actions" class="account-actions"><button id="account-register" type="button"></button><button id="account-login" type="button"></button></div>
        <div id="account-signed-actions" hidden>
          <form id="redeem-form"><label id="redeem-label" for="redeem-code"></label><div class="account-inline"><input id="redeem-code" autocomplete="off" spellcheck="false" maxlength="64" placeholder="RDST-…"/><button id="redeem-submit" type="submit"></button></div></form>
          <div class="account-actions"><button id="account-refresh" type="button"></button><button id="telegram-link" type="button"></button><button id="telegram-unlink" type="button" hidden></button><button id="account-logout" type="button"></button></div>
          <p id="telegram-status"></p><a id="telegram-url" href="#" target="_blank" rel="noopener noreferrer" hidden></a>
        </div>
      </div>
    </div>
    <div id="rotate-overlay" class="rotate-overlay"><div class="rotate-symbol" aria-hidden="true">▯</div><strong data-i18n="rotateTitle"></strong><p data-i18n="rotateDescription"></p></div>
    <div id="loading" class="loading"><span><span data-i18n="loading"></span><span class="loading-dots" aria-hidden="true">...</span></span></div>
  </div>
`;

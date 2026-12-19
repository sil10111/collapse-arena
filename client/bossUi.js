// Boss 讨伐模式前端 HUD（增量 diff 防抖）、三选一增益、侦察机切换（侦察期隐藏 Boss 技能组）与战术技按钮
import { describeBuff, TACTICAL_BY_ID } from '../shared/config/bossMode.js';
import { HEROES } from '../shared/config/heroes/index.js';

let lastHudKey = '';
let lastBuffKey = '';
let lastDroneKey = '';
let lastLegendMap = '';

export function updateBossUi(v, session, onPickBuff, onSwitchDrone, onCastTac) {
  const hud = document.getElementById('boss-hud');
  const buffEl = document.getElementById('boss-buff-ui');
  const droneEl = document.getElementById('drone-bar');
  const nextDroneBtn = document.getElementById('btn-next-drone');
  const tacBtn = document.getElementById('btn-tac');
  const ctlEl = document.getElementById('controls');
  const tipEl = document.getElementById('boss-tip');
  const helpBtn = document.getElementById('btn-boss-help');
  const legendEl = document.getElementById('boss-legend');
  const bm = v && v.bm;

  if (!bm || (v.ph !== 'round' && v.ph !== 'countdown')) {
    if (hud) hud.classList.add('hidden');
    if (buffEl) buffEl.classList.add('hidden');
    if (droneEl) droneEl.classList.add('hidden');
    if (nextDroneBtn) nextDroneBtn.classList.add('hidden');
    if (tacBtn) tacBtn.classList.add('hidden');
    if (tipEl) tipEl.classList.add('hidden');
    if (helpBtn) helpBtn.classList.add('hidden');
    if (legendEl) legendEl.classList.add('hidden');
    if (ctlEl) ctlEl.classList.remove('recon-hide');
    lastHudKey = ''; lastBuffKey = ''; lastDroneKey = ''; lastLegendMap = '';
    return;
  }

  // 开局 6 秒自动淡出阵营目标条（同步 35s 侦察期与实验室特性）
  if (tipEl) {
    const showTip = v.ph === 'round' && (v.rt || 0) < 6.5;
    tipEl.classList.toggle('hidden', !showTip);
    if (showTip) {
      const isLab = bm.mp === 'lab';
      tipEl.textContent = session.myTeam === 0
        ? (isLab ? '前 35s 切 1~5 侦察机搜寻身份 · 降临后砸破防爆门/生化破口并摧毁核心' : '前 35s 切 1~5 侦察机搜寻身份 · 降临后砸墙破封并摧毁中心核心')
        : (isLab ? '破译终端延长核心解锁 · 踩门旁开关落锁铁门挡住 Boss · 炮台/安全舱周旋击杀 Boss' : '探索地图破译终端延长时间 · 用炮台/安全庇护所周旋击杀 Boss');
    }
  }
  // 小地图旁紧凑 ? 图例按钮（默认收起，点击展开/收起）
  if (helpBtn && legendEl) {
    helpBtn.classList.remove('hidden');
    if (!helpBtn._bound) {
      helpBtn._bound = true;
      helpBtn.addEventListener('click', () => legendEl.classList.toggle('hidden'));
    }
    const mp = bm.mp || 'sanctum';
    if (lastLegendMap !== mp) {
      lastLegendMap = mp;
      legendEl.innerHTML = mp === 'lab'
        ? '<b>地下实验室 · 机关图例</b>'
          + '<div class="lg-row"><i style="background:#22d3ee"></i>重型铁门：踩开关封路 6s</div>'
          + '<div class="lg-row"><i style="background:#fb923c"></i>可破坏防爆门/玻璃墙：打碎开捷径</div>'
          + '<div class="lg-row"><i style="background:#38bdf8"></i>破译台：停留破译镇压核心(+45s)</div>'
          + '<div class="lg-row"><i style="background:#f97316"></i>粒子炮台：停留 3.5s 轰击 Boss</div>'
          + '<div class="lg-row"><i style="background:#06b6d4"></i>液氮罐：打爆释放冰雾+减速</div>'
          + '<div class="lg-row"><i style="background:#d946ef"></i>生化破口：打破涌出深渊实验体</div>'
          + '<div class="lg-row"><i style="background:#34d399"></i>西南安全舱：清除者快速回血</div>'
        : '<b>崩塌圣坛 · 机关图例</b>'
          + '<div class="lg-row"><i style="background:#38bdf8"></i>破译台：停留破译镇压核心(+45s)</div>'
          + '<div class="lg-row"><i style="background:#fb923c"></i>轨道炮台：停留 3.5s 轰击 Boss</div>'
          + '<div class="lg-row"><i style="background:#f97316"></i>熔核晶柱：打爆范围爆震眩晕</div>'
          + '<div class="lg-row"><i style="background:#d946ef"></i>边缘封印墙：打破释放深渊怪</div>'
          + '<div class="lg-row"><i style="background:#fbbf24"></i>过载圣坛：抢踩回血+增伤/充能</div>'
          + '<div class="lg-row"><i style="background:#34d399"></i>西南庇护所：清除者快速回血</div>';
    }
  }

  const isBossMe = session.myTeam === 0;
  const isReconBoss = !!(isBossMe && bm.rc);

  if (ctlEl) ctlEl.classList.toggle('recon-hide', isReconBoss);
  if (nextDroneBtn) {
    nextDroneBtn.classList.toggle('hidden', !isReconBoss);
    if (!nextDroneBtn._bound) {
      nextDroneBtn._bound = true;
      nextDroneBtn.addEventListener('pointerdown', e => { e.preventDefault(); onSwitchDrone(-1); });
    }
  }

  if (hud) {
    hud.classList.remove('hidden');
    const b = bm.boss;
    const hp = b ? b.hp : 0, mhp = b ? b.mhp : 1, ph = b ? b.ph : 1;
    const core = bm.core || {};
    const rcSec = bm.rc ? Math.ceil(bm.rcT) : 0;
    const coreSec = !core.ul ? Math.ceil(core.ulT || 0) : core.shT > 0 ? Math.ceil(core.shT) : core.hp;
    const buffSec = Math.ceil(bm.nextBuff || 0);
    let rosterKey = '';
    if (isBossMe && v.pl) {
      rosterKey = v.pl.filter(p => p.tm === 1).map(p => {
        const u = v.u.find(x => x.s === p.s);
        return (p.rev ? p.h : '?') + (u && u.dead && u.rp ? Math.ceil(u.rp) : '');
      }).join(',');
    } else if (!isBossMe) {
      const meU = v.u.find(x => x.s === session.mySlot);
      rosterKey = meU && meU.dead && meU.rp ? 'D' + Math.ceil(meU.rp) : '';
    }
    const hkey = `${hp}/${mhp}|${ph}|${rcSec}|${core.ul ? 1 : 0}:${coreSec}|${bm.ciD || 0}|${buffSec}|${rosterKey}`;
    if (hkey !== lastHudKey) {
      lastHudKey = hkey;
      const bossHero = b && HEROES[b.h];
      const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, mhp)) * 100));
      const phTxt = ph === 3 ? '终焉狂暴 P3' : ph === 2 ? '狂怒 P2' : 'P1';
      const coreTxt = !core.ul ? `核心锁闭 ${coreSec}s` : core.shT > 0 ? `核心护盾 ${coreSec}s` : `稳定核心 ${core.hp}/${core.mhp}`;
      const reconTxt = bm.rc ? `<span class="bh-tag warn">侦察潜伏 ${rcSec}s</span>` : '';
      let rosterHtml = '';
      if (isBossMe && v.pl) {
        const slayers = v.pl.filter(p => p.tm === 1);
        rosterHtml = '<div class="bh-roster">' + slayers.map(p => {
          const u = v.u.find(x => x.s === p.s);
          const deadT = u && u.dead && u.rp ? `(${Math.ceil(u.rp)}s)` : '';
          const name = p.rev ? (HEROES[p.h]?.name || p.h) : '未知?';
          return `<span class="bh-chip ${p.rev ? 'rev' : ''} ${u && u.dead ? 'dead' : ''}">${name}${deadT}</span>`;
        }).join('') + '</div>';
      } else if (!isBossMe) {
        const meU = v.u.find(x => x.s === session.mySlot);
        if (meU && meU.dead && meU.rp) rosterHtml = `<div class="bh-roster"><span class="bh-chip dead">复活倒计时 ${Math.ceil(meU.rp)}s（将在安全庇护所复活）</span></div>`;
      }
      hud.innerHTML = `
        <div class="bh-top">
          <span class="bh-name"><b>${bossHero ? bossHero.name : 'Boss'}</b> <em class="ph-${ph}">${phTxt}</em></span>
          <span class="bh-stats">双抗 ${b ? b.ar : 0}% · 韧性 ${b ? b.ten : 0}%</span>
          <span class="bh-meta">${reconTxt}<span class="bh-tag">${coreTxt}</span><span class="bh-tag">破译 ${bm.ciD || 0}/${bm.ciM || 6}</span><span class="bh-tag">增益 ${buffSec}s</span></span>
        </div>
        <div class="bh-bar"><i style="width:${hpPct.toFixed(1)}%"></i><span>${hp} / ${mhp}</span></div>
        ${rosterHtml}
      `;
    }
  }

  const myOffer = bm.offers && bm.offers[session.mySlot];
  if (buffEl) {
    if (myOffer && myOffer.ids && myOffer.ids.length) {
      const key = myOffer.rd + ':' + myOffer.ids.join(',');
      buffEl.classList.remove('hidden');
      if (key !== lastBuffKey) {
        lastBuffKey = key;
        const isB = !!myOffer.boss;
        const cards = myOffer.ids.map(id => {
          const info = describeBuff(id, isB, v.mode);
          if (!info) return '';
          return `<button class="bb-card ${isB ? 'boss' : 'slayer'}" data-bb="${id}" type="button">
            <div class="bb-h"><b>${info.name}</b><span class="bb-tag">${info.badge}</span></div>
            <p>${info.desc}</p>
          </button>`;
        }).join('');
        buffEl.innerHTML = `<div class="bb-box">
          <div class="bb-title"><b>第 ${myOffer.rd} 轮增益三选一</b><span>${bm.offline ? '已暂停 · 点击生效' : `剩余 ${Math.ceil(myOffer.left)}s`}</span></div>
          <div class="bb-grid">${cards}</div>
        </div>`;
        buffEl.querySelectorAll('[data-bb]').forEach(btn => btn.addEventListener('click', () => onPickBuff(btn.dataset.bb)));
      } else if (!bm.offline) {
        const sp = buffEl.querySelector('.bb-title span');
        if (sp) sp.textContent = `剩余 ${Math.ceil(myOffer.left)}s`;
      }
    } else {
      buffEl.classList.add('hidden');
      lastBuffKey = '';
    }
  }

  if (droneEl) {
    if (isReconBoss && bm.dr) {
      droneEl.classList.remove('hidden');
      const dkey = bm.ad + '|' + bm.dr.map(d => d.hp > 0 ? 1 : Math.ceil(d.cd)).join(',');
      if (dkey !== lastDroneKey) {
        lastDroneKey = dkey;
        droneEl.innerHTML = '<span class="dr-lbl">侦察机(1-5)</span>' + bm.dr.map(d =>
          `<button class="dr-btn ${d.id === bm.ad ? 'on' : ''} ${d.hp <= 0 ? 'dead' : ''}" data-dr="${d.id}" type="button">${d.id + 1}${d.hp <= 0 ? '·' + Math.ceil(d.cd) + 's' : ''}</button>`
        ).join('');
        droneEl.querySelectorAll('[data-dr]').forEach(btn => btn.addEventListener('click', () => onSwitchDrone(+btn.dataset.dr)));
      }
    } else {
      droneEl.classList.add('hidden');
      lastDroneKey = '';
    }
  }

  if (tacBtn) {
    const meU = v.u.find(u => u.s === session.mySlot);
    const tac = meU && meU.tac && TACTICAL_BY_ID[meU.tac];
    if (tac && !isReconBoss) {
      tacBtn.classList.remove('hidden');
      const cd = (meU.cd && meU.cd.tac) || 0;
      const lbl = tacBtn.querySelector('.sk-lbl');
      const num = tacBtn.querySelector('.sk-num');
      const cdTxt = cd > 0.05 ? String(Math.ceil(cd)) : '';
      if (lbl && lbl.textContent !== tac.short) lbl.textContent = tac.short;
      if (num && num.textContent !== cdTxt) num.textContent = cdTxt;
      tacBtn.classList.toggle('cooling', cd > 0.05);
      if (!tacBtn._bound) {
        tacBtn._bound = true;
        tacBtn.addEventListener('pointerdown', e => { e.preventDefault(); onCastTac(); });
      }
    } else {
      tacBtn.classList.add('hidden');
    }
  }
}

// Boss 讨伐模式前端 HUD、三选一增益浮层、侦察机器人切换条与战术小技能按钮更新
import { describeBuff, TACTICAL_BY_ID } from '../shared/config/bossMode.js';
import { HEROES } from '../shared/config/heroes/index.js';

let lastBuffKey = '';
let lastDroneKey = '';

export function updateBossUi(v, session, onPickBuff, onSwitchDrone, onCastTac) {
  const hud = document.getElementById('boss-hud');
  const buffEl = document.getElementById('boss-buff-ui');
  const droneEl = document.getElementById('drone-bar');
  const tacBtn = document.getElementById('btn-tac');
  const bm = v && v.bm;

  if (!bm || (v.ph !== 'round' && v.ph !== 'countdown')) {
    if (hud) hud.classList.add('hidden');
    if (buffEl) buffEl.classList.add('hidden');
    if (droneEl) droneEl.classList.add('hidden');
    if (tacBtn) tacBtn.classList.add('hidden');
    lastBuffKey = '';
    return;
  }

  // 1. 顶部 Boss 专属 HUD
  if (hud) {
    hud.classList.remove('hidden');
    const b = bm.boss;
    const bossHero = b && HEROES[b.h];
    const hpPct = b ? Math.max(0, Math.min(100, (b.hp / Math.max(1, b.mhp)) * 100)) : 0;
    const phTxt = b && b.ph === 3 ? '终焉狂暴 P3' : b && b.ph === 2 ? '狂怒 P2' : 'P1';
    const core = bm.core || {};
    const coreTxt = !core.ul
      ? `核心锁闭 ${Math.ceil(core.ulT || 0)}s`
      : core.shT > 0
        ? `核心护盾 ${Math.ceil(core.shT)}s`
        : `稳定核心 ${core.hp}/${core.mhp}`;
    const reconTxt = bm.rc ? `<span class="bh-tag warn">侦察潜伏 ${Math.ceil(bm.rcT)}s</span>` : '';
    const isBossMe = session.myTeam === 0;
    // Boss 视角显示清除者身份迷雾状态
    let rosterHtml = '';
    if (isBossMe && v.pl) {
      const slayers = v.pl.filter(p => p.tm === 1);
      rosterHtml = '<div class="bh-roster">' + slayers.map(p => {
        const u = v.u.find(x => x.s === p.s);
        const deadT = u && u.dead && u.rp ? `(${Math.ceil(u.rp)}s)` : '';
        const name = p.rev ? (HEROES[p.h]?.name || p.h) : '未知?';
        return `<span class="bh-chip ${p.rev ? 'rev' : ''} ${u && u.dead ? 'dead' : ''}">${name}${deadT}</span>`;
      }).join('') + '</div>';
    } else if (!isBossMe && v.pl) {
      const meU = v.u.find(x => x.s === session.mySlot);
      if (meU && meU.dead && meU.rp) rosterHtml = `<div class="bh-roster"><span class="bh-chip dead">复活倒计时 ${Math.ceil(meU.rp)}s（将在安全庇护所复活）</span></div>`;
    }
    hud.innerHTML = `
      <div class="bh-top">
        <span class="bh-name"><b>${bossHero ? bossHero.name : 'Boss'}</b> <em class="ph-${b ? b.ph : 1}">${phTxt}</em></span>
        <span class="bh-stats">双抗 ${b ? b.ar : 0}% · 韧性 ${b ? b.ten : 0}%</span>
        <span class="bh-meta">${reconTxt}<span class="bh-tag">${coreTxt}</span><span class="bh-tag">破译 ${bm.ciD || 0}/${bm.ciM || 6}</span><span class="bh-tag">增益 ${Math.ceil(bm.nextBuff || 0)}s</span></span>
      </div>
      <div class="bh-bar"><i style="width:${hpPct.toFixed(1)}%"></i><span>${b ? b.hp : 0} / ${b ? b.mhp : 0}</span></div>
      ${rosterHtml}
    `;
  }

  // 2. 定时双端三选一增益浮层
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

  // 3. Boss 侦察期 1~5 号机器人切换栏
  if (droneEl) {
    if (session.myTeam === 0 && bm.rc && bm.dr) {
      droneEl.classList.remove('hidden');
      const dkey = bm.ad + '|' + bm.dr.map(d => d.hp > 0 ? 1 : Math.ceil(d.cd)).join(',');
      if (dkey !== lastDroneKey) {
        lastDroneKey = dkey;
        droneEl.innerHTML = '<span class="dr-lbl">切换侦察机(1-5)</span>' + bm.dr.map(d =>
          `<button class="dr-btn ${d.id === bm.ad ? 'on' : ''} ${d.hp <= 0 ? 'dead' : ''}" data-dr="${d.id}" type="button">${d.id + 1}${d.hp <= 0 ? '·' + Math.ceil(d.cd) + 's' : ''}</button>`
        ).join('');
        droneEl.querySelectorAll('[data-dr]').forEach(btn => btn.addEventListener('click', () => onSwitchDrone(+btn.dataset.dr)));
      }
    } else {
      droneEl.classList.add('hidden');
      lastDroneKey = '';
    }
  }

  // 4. 专属战术小技能按钮（#btn-tac，快捷键 F）
  if (tacBtn) {
    const meU = v.u.find(u => u.s === session.mySlot);
    const tac = meU && meU.tac && TACTICAL_BY_ID[meU.tac];
    if (tac && !bm.rc) {
      tacBtn.classList.remove('hidden');
      const cd = (meU.cd && meU.cd.tac) || 0;
      const lbl = tacBtn.querySelector('.sk-lbl');
      const num = tacBtn.querySelector('.sk-num');
      if (lbl) lbl.textContent = tac.short;
      if (num) num.textContent = cd > 0.05 ? Math.ceil(cd) : '';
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

/**
 * 表の横スクロールを、表の下まで行かずに操作できる「つまみ付きの帯」。
 * - つまみをつかんで動かす（ポインタに 1:1 で追従。アニメーションはしない）
 * - 帯のどこを押しても、そこへつまみが来てそのままつかめる
 * - 帯の上でホイールを回すと、表が横に動く（ページを縦に送っている最中は横取りしない）
 * 同じ scroller に複数つないでよい（表の見出しの下と、上部バー下の公演名の帯の 2 か所で使う）。
 * 見せるかどうかは CSS 側で決める（PC のマウス・トラックパッドだけ）。
 */
const PAGE_SCROLL_LATCH_MS = 250;
const MIN_THUMB_PX = 44;

let lastPageScrollAt = 0;
window.addEventListener('scroll', () => { lastPageScrollAt = performance.now(); }, { passive: true });

export class HScrollRail {
  constructor({ scroller, mount, className = '', onScrollableChange = null }) {
    this.scroller = scroller;
    this.onScrollableChange = onScrollableChange;
    this.thumbW = 0;
    this.trackW = 0;
    this.drag = null;

    this.el = document.createElement('div');
    this.el.className = `hs-rail ${className}`.trim();
    // 操作は表そのもの（キーボード・支援技術はそちらで横に送れる）に任せ、帯は読み上げない
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = '<div class="hs-corner"></div><div class="hs-lane"><div class="hs-track"><div class="hs-thumb"><span class="hs-grip"></span></div></div></div>';
    this.corner = this.el.querySelector('.hs-corner');
    this.lane = this.el.querySelector('.hs-lane');
    this.track = this.el.querySelector('.hs-track');
    this.thumb = this.el.querySelector('.hs-thumb');
    mount.append(this.el);

    this.lane.addEventListener('pointerdown', (e) => this.onDown(e));
    this.lane.addEventListener('pointermove', (e) => this.onMove(e));
    this.lane.addEventListener('pointerup', (e) => this.onUp(e));
    this.lane.addEventListener('pointercancel', (e) => this.onUp(e));
    this.el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    scroller.addEventListener('scroll', () => this.paint(), { passive: true });
    const remeasure = () => this.measure();
    const ro = new ResizeObserver(remeasure);
    ro.observe(scroller);
    const grid = scroller.querySelector('.timetable-grid');
    if (grid) {
      ro.observe(grid);
      new MutationObserver(remeasure).observe(grid, { childList: true });
    }
    this.measure();
  }

  get maxScroll() {
    return Math.max(0, this.scroller.scrollWidth - this.scroller.clientWidth);
  }

  measure() {
    const max = this.maxScroll;
    this.el.classList.toggle('is-idle', max <= 0);
    // 帯の出し入れ（表の溝の開け閉め）を先に済ませてから、帯の幅を測る
    if (this.onScrollableChange) this.onScrollableChange(max > 0);
    const axis = this.scroller.querySelector('.time-axis-col');
    this.corner.style.width = `${axis ? axis.offsetWidth : 0}px`;
    this.trackW = this.track.clientWidth;
    const ratio = this.scroller.clientWidth / (this.scroller.scrollWidth || 1);
    this.thumbW = max > 0 ? Math.min(this.trackW, Math.max(MIN_THUMB_PX, Math.round(this.trackW * ratio))) : this.trackW;
    this.thumb.style.width = `${this.thumbW}px`;
    this.paint();
  }

  paint() {
    const max = this.maxScroll;
    const room = Math.max(0, this.trackW - this.thumbW);
    const x = max > 0 ? (this.scroller.scrollLeft / max) * room : 0;
    this.thumb.style.transform = `translateX(${x}px)`;
  }

  onDown(e) {
    if (e.button !== 0 || this.maxScroll <= 0) return;
    e.preventDefault();
    const thumbRect = this.thumb.getBoundingClientRect();
    // つまみの外を押したら、押した所へつまみの中心を寄せてから、そのままつかむ
    if (e.clientX < thumbRect.left || e.clientX > thumbRect.right) {
      const trackRect = this.track.getBoundingClientRect();
      const room = Math.max(1, this.trackW - this.thumbW);
      const x = Math.min(room, Math.max(0, e.clientX - trackRect.left - this.thumbW / 2));
      this.scroller.scrollLeft = (x / room) * this.maxScroll;
    }
    this.drag = { x: e.clientX, left: this.scroller.scrollLeft };
    this.lane.setPointerCapture(e.pointerId);
    this.el.classList.add('is-dragging');
  }

  onMove(e) {
    if (!this.drag) return;
    const room = Math.max(1, this.trackW - this.thumbW);
    this.scroller.scrollLeft = this.drag.left + (e.clientX - this.drag.x) * (this.maxScroll / room);
  }

  onUp(e) {
    if (!this.drag) return;
    this.drag = null;
    if (this.lane.hasPointerCapture(e.pointerId)) this.lane.releasePointerCapture(e.pointerId);
    this.el.classList.remove('is-dragging');
  }

  onWheel(e) {
    if (this.maxScroll <= 0) return;
    // ページを縦に送っている途中で帯がカーソルの下を通っただけなら、横取りしない
    if (performance.now() - lastPageScrollAt < PAGE_SCROLL_LATCH_MS) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.scroller.clientWidth : 1;
    this.scroller.scrollLeft += delta * unit;
  }
}

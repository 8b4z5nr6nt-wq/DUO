// A single pair of controls advances both halves of a flashcard, or one
// answer form. Page turns overlap by one line to keep wrapped text readable.
class ReadingPages extends HTMLElement {
  connectedCallback() {
    const card = this.previousElementSibling;
    this.regions = card.matches(".swipe-card")
      ? [...card.querySelectorAll(".card-question, .card-answer")]
      : [card];
    this.innerHTML =
      '<button type="button" aria-label="本文の前のページ">‹ 前へ</button><output aria-live="polite"></output><button type="button" aria-label="本文の次のページ">次へ ›</button>';
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", "本文のページ送り");
    this.page = 0;
    const buttons = this.querySelectorAll("button");
    buttons[0].onclick = () => this.turn(this.page - 1);
    buttons[1].onclick = () => this.turn(this.page + 1);
    this.resize = new ResizeObserver(() => this.refresh());
    for (const region of this.regions) {
      this.resize.observe(region);
      for (const child of region.children) this.resize.observe(child);
    }
    this.onRegionScroll = () => {
      // Keyboard focus can bring an input into view inside a clipped page.
      const index = Math.max(
        ...this.regions.map((region) =>
          Math.ceil((region.scrollTop - 1) / this.step(region)),
        ),
      );
      this.refresh(index);
    };
    this.regions.forEach((region) =>
      region.addEventListener("scroll", this.onRegionScroll),
    );
    this.refresh();
  }
  step(region) {
    return Math.max(
      1,
      region.clientHeight - Math.min(30, region.clientHeight / 4),
    );
  }
  refresh(index = this.page) {
    const last = Math.max(
      0,
      ...this.regions.map((region) =>
        Math.ceil(
          Math.max(0, region.scrollHeight - region.clientHeight - 1) /
            this.step(region),
        ),
      ),
    );
    this.hidden = last === 0;
    this.last = last;
    this.page = Math.max(0, Math.min(last, index));
    this.firstElementChild.disabled = this.page === 0;
    this.lastElementChild.disabled = this.page === last;
    const label = `${this.page + 1} / ${last + 1}`;
    if (this.children[1].textContent !== label)
      this.children[1].textContent = label;
  }
  turn(index) {
    this.refresh(index);
    for (const region of this.regions)
      region.scrollTop = this.page * this.step(region);
  }
  disconnectedCallback() {
    this.resize?.disconnect();
    this.regions?.forEach((region) =>
      region.removeEventListener("scroll", this.onRegionScroll),
    );
  }
}
customElements.define("reading-pages", ReadingPages);

const token = canvas.tokens.controlled[0];
if (!token) {
  console.warn("No token selected.");
  return;
}

class ShieldDirectionApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "shield-direction-app", tag: "div", window: { title: "Shield Direction" }, position: { width: 360 } };

  constructor(token, options = {}) {
    super(options);
    this.token = token;
  }

  get currentDirection() {
    return this.token.document.flags?.["mage-hand-press-dark-matter"]?.shieldFacing ?? "front";
  }

  get directions() {
    return {
      front: "Front",
      frontRight: "Front Right",
      right: "Right",
      rearRight: "Rear Right",
      rear: "Rear",
      rearLeft: "Rear Left",
      left: "Left",
      frontLeft: "Front Left"
    };
  }

  getAngle(dir) {
    switch (dir) {
      case "front": return 0;
      case "frontRight": return 45;
      case "right": return 90;
      case "rearRight": return 135;
      case "rear": return 180;
      case "rearLeft": return 225;
      case "left": return 270;
      case "frontLeft": return 315;
      default: return 0;
    }
  }

  normalizeAngle(angle) {
    return ((angle % 360) + 360) % 360;
  }

  getWorldAngle(relativeAngle = 0) {
    const baseRotation = this.token.document.rotation || 0;

    return this.normalizeAngle(baseRotation + 180 + relativeAngle);
  }

  getFlipState() {
    const texture = this.token.document.texture ?? {};
    const source = this.token.document._source ?? {};
    const sourceTexture = source.texture ?? {};
    const mirrorX = this.token.document.mirrorX ?? false;
    const mirrorY = this.token.document.mirrorY ?? false;
    const sourceMirrorX = source.mirrorX ?? false;
    const sourceMirrorY = source.mirrorY ?? false;
    const scaleX = Number(texture.scaleX ?? 1);
    const scaleY = Number(texture.scaleY ?? 1);
    const sourceScaleX = Number(sourceTexture.scaleX ?? 1);
    const sourceScaleY = Number(sourceTexture.scaleY ?? 1);
    const meshScaleX = Number(this.token.mesh?.scale?.x ?? this.token.texture?.scale?.x ?? 1);
    const meshScaleY = Number(this.token.mesh?.scale?.y ?? this.token.texture?.scale?.y ?? 1);

    return {
      horizontal: Boolean(mirrorX) || Boolean(sourceMirrorX) || scaleX < 0 || sourceScaleX < 0 || meshScaleX < 0,
      vertical: Boolean(mirrorY) || Boolean(sourceMirrorY) || scaleY < 0 || sourceScaleY < 0 || meshScaleY < 0
    };
  }

  flipShieldRelativeAngle(angle = 0) {
    const { horizontal, vertical } = this.getFlipState();
    let flippedAngle = this.normalizeAngle(angle);

    // Horizontal image flip swaps left/right shield sectors.
    if (horizontal) flippedAngle = this.normalizeAngle(-flippedAngle);

    // Vertical image flip swaps front/rear shield sectors.
    if (vertical) flippedAngle = this.normalizeAngle(180 - flippedAngle);

    return flippedAngle;
  }

  getShieldAngleOffset() {
    const { horizontal, vertical } = this.getFlipState();
    return horizontal && vertical ? 180 : 0;
  }

  getShieldWorldAngle(relativeAngle = 0) {
    return this.getWorldAngle(relativeAngle + this.getShieldAngleOffset());
  }

  getDirectionFromAngle(angle) {
    const normalized = this.normalizeAngle(angle);
    const index = Math.round(normalized / 45) % 8;
    const directions = ["front", "frontRight", "right", "rearRight", "rear", "rearLeft", "left", "frontLeft"];
    return directions[index];
  }

  getRelativeDirectionFromWorldAngle(worldAngle) {
    const displayedRelativeAngle = this.normalizeAngle(worldAngle - this.getWorldAngle() - this.getShieldAngleOffset());
    return this.getDirectionFromAngle(displayedRelativeAngle);
  }

  getUiAngleFromWorldAngle(worldAngle) {
    return this.normalizeAngle(worldAngle - 90);
  }

  getWorldAngleFromUiAngle(uiAngle) {
    return this.normalizeAngle(uiAngle + 90);
  }

  getButtonTransform(dir) {
    const angle = this.getAngle(dir);
    return 'rotate(' + angle + 'deg) translate(72px) rotate(-' + angle + 'deg)';
  }

  setActiveButton(buttons, dir) {
    const activeUiAngle = this.getUiAngleFromWorldAngle(this.getShieldWorldAngle(this.getAngle(dir)));

    for (const btn of buttons) {
      btn.style.background = Number(btn.dataset.angle) === activeUiAngle ? "#00aaff" : "#555";
    }
  }

  async _renderHTML() {
    const activeUiAngle = this.getUiAngleFromWorldAngle(this.getShieldWorldAngle(this.getAngle(this.currentDirection)));
    const buttons = Object.keys(this.directions).map(dir => {
      const angle = this.getAngle(dir);
      const active = angle === activeUiAngle ? "#00aaff" : "#555";
      return '<div class="dir-btn" data-angle="' + angle + '" style="position:absolute;top:50%;left:50%;width:26px;height:26px;margin:-13px;border-radius:50%;background:' + active + ';transform:' + this.getButtonTransform(dir) + ';cursor:pointer;"></div>';
    }).join("");

    return '<div style="padding:10px; text-align:center;"><div id="preview" style="width:180px;height:180px;margin:0 auto 10px auto;position:relative;border:2px solid #888;border-radius:50%;overflow:hidden;"><div id="wedge" style="position:absolute;width:100%;height:100%;clip-path: polygon(50% 50%, 99% 34%, 99% 66%);background: rgba(0,150,255,0.5);transform-origin:50% 50%;"></div><div id="frontLine" style="position:absolute;top:50%;left:50%;width:2px;height:75px;background:#fff;transform-origin:50% 100%;"></div>' + buttons + '</div><button id="closeBtn" style="width:100%;">Close</button></div>';
  }

  async _replaceHTML(html, container) {
    container.innerHTML = html;

    const wedge = container.querySelector("#wedge");
    const line = container.querySelector("#frontLine");
    const buttons = container.querySelectorAll(".dir-btn");

    const update = (dir) => {
      const final = this.getShieldWorldAngle(this.getAngle(dir));
      const wedgeRot = final - 90;
      const frontRot = this.getWorldAngle();

      wedge.style.transform = 'rotate(' + wedgeRot + 'deg)';
      line.style.transform = 'translate(-50%, -100%) rotate(' + frontRot + 'deg)';
    };

    update(this.currentDirection);

    for (const btn of buttons) {
      btn.addEventListener("click", async () => {
        const uiAngle = Number(btn.dataset.angle);
        const worldAngle = this.getWorldAngleFromUiAngle(uiAngle);
        const dir = this.getRelativeDirectionFromWorldAngle(worldAngle);

        await this.token.document.update({
          "flags.mage-hand-press-dark-matter.shieldFacing": dir
        });

        this.setActiveButton(buttons, dir);
        update(dir);
      });
    }

    container.querySelector("#closeBtn").addEventListener("click", () => this.close());
  }
}

new ShieldDirectionApp(token).render(true);

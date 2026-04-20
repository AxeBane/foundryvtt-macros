const token = canvas.tokens.controlled[0];
if (!token) {
  console.warn("No token selected.");
  return;
}

class RotationApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "token-rotation-app",
    tag: "div",
    window: { title: "Set Rotation" },
    position: { width: 360 }
  };

  constructor(token, options = {}) {
    super(options);
    this.token = token;
  }

  // Convert Foundry rotation → UI (north = 0)
  get currentRotation() {
    return (this.token.document.rotation + 90) % 360;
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

  async _renderHTML() {
    const current = this.currentRotation;

    const buttons = Object.keys(this.directions).map(dir => {
      const angle = this.getAngle(dir);
      const active = angle === current ? "#00aaff" : "#555";
      return '<div class="dir-btn" data-angle="' + angle + '" style="position:absolute;top:50%;left:50%;width:26px;height:26px;margin:-13px;border-radius:50%;background:' + active + ';transform: rotate(' + angle + 'deg) translate(72px) rotate(-' + angle + 'deg);cursor:pointer;"></div>';
    }).join("");

    return '<div style="padding:10px; text-align:center;">'
      + '<div id="preview" style="width:180px;height:180px;margin:0 auto 10px auto;position:relative;border:2px solid #888;border-radius:50%;overflow:hidden;">'
      + buttons
      + '</div>'
      + '<button id="closeBtn" style="width:100%;">Close</button>'
      + '</div>';
  }

  async _replaceHTML(html, container) {
    container.innerHTML = html;

    const buttons = container.querySelectorAll(".dir-btn");

    for (const btn of buttons) {
      btn.addEventListener("click", async () => {
        const uiAngle = Number(btn.dataset.angle);
        const foundryAngle = (uiAngle + 270) % 360;

        await this.token.document.update(
          { rotation: foundryAngle },
          { animate: false }
        );

        for (const b of buttons) b.style.background = "#555";
        btn.style.background = "#00aaff";
      });
    }

    container.querySelector("#closeBtn").addEventListener("click", () => this.close());
  }
}

new RotationApp(token).render(true);

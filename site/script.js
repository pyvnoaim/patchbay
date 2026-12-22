// CRT plasma behind the hero: React Bits' CRTWarp shader on raw WebGL, one fullscreen quad,
// because this page has no bundler. Colours come from the theme tokens.
(function () {
  var hero = document.querySelector(".hero");
  var canvas = document.getElementById("crt");
  if (!hero || !canvas) return;

  var slow = window.matchMedia("(prefers-reduced-motion: reduce)");
  var gl = canvas.getContext("webgl", {
    antialias: false,
    alpha: false,
    powerPreference: "low-power",
  });
  if (!gl) {
    canvas.remove();
    return;
  }

  var VERT =
    "attribute vec2 p;varying vec2 vUv;void main(){vUv=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}";

  var FRAG = [
    "precision highp float;",
    "varying vec2 vUv;",
    "uniform vec2 uResolution;",
    "uniform float uTime;",
    "uniform vec3 uColor;",
    "uniform vec3 uBackgroundColor;",
    "uniform float uCurvature, uScanlineStrength, uScanlineFrequency;",
    "uniform float uWaveAmplitude, uWaveFrequency, uBloom, uBloomRadius;",
    "uniform float uNoise, uVignette, uBrightness, uRgbShift, uMouseStrength;",
    "uniform vec2 uPointer;",

    "float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",

    "vec2 crtCurve(vec2 uv, float radius){",
    "  vec2 p=(uv-0.5)*2.0;",
    "  float r=max(radius,1.415);",
    "  float cornerScale=r/sqrt(max(r*r-2.0,0.001));",
    "  p=r*p/sqrt(max(r*r-dot(p,p),0.001));",
    "  p/=cornerScale;",
    "  return p*0.5+0.5;",
    "}",

    "float plasma(vec2 uv, float t){",
    "  float f=max(uWaveFrequency/2.2,0.001);",
    "  uv=(uv-0.5)*f+0.5;",
    "  float scan=0.5-0.5*cos(uv.y*3.14159265*uScanlineFrequency);",
    "  scan=mix(1.0,scan,uScanlineStrength);",
    "  uv*=vec2(80.0,24.0); uv=ceil(uv); uv/=vec2(80.0,24.0);",
    "  float amp=uWaveAmplitude/0.28;",
    "  float v=0.0;",
    "  v+=0.7*sin(0.5*uv.x+t/5.0);",
    "  v+=3.0*sin(1.6*uv.y+t/5.0);",
    "  v+=sin(10.0*(uv.y*sin(t/2.0)+uv.x*cos(t/5.0))+t/2.0);",
    "  float cx=uv.x+0.5*sin(t/2.0);",
    "  float cy=uv.y+0.5*cos(t/4.0);",
    "  v+=0.4*sin(sqrt(100.0*cx*cx+100.0*cy*cy+1.0)+t);",
    "  v+=0.9*sin(sqrt(75.0*cx*cx+25.0*cy*cy+1.0)+t);",
    "  v-=1.4*sin(sqrt(256.0*cx*cx+25.0*cy*cy+1.0)+t);",
    "  v+=0.3*sin(0.5*uv.y+uv.x+sin(t));",
    "  return scan*floor(3.0*(0.5+0.499*sin(v*amp)))/3.0;",
    "}",

    "void main(){",
    "  float curveRadius=(1.1+0.42/max(uCurvature,0.001))*exp(-uPointer.y*uMouseStrength*0.4);",
    "  vec2 uv=crtCurve(vUv,curveRadius);",
    "  uv.x-=uPointer.x*uMouseStrength*0.035;",
    "  float s=plasma(uv,uTime);",
    "  float r=0.01*uBloomRadius;",
    "  float glow=s*0.2;",
    "  glow+=plasma(uv+vec2(r,0.0),uTime)*0.12;",
    "  glow+=plasma(uv-vec2(r,0.0),uTime)*0.12;",
    "  glow+=plasma(uv+vec2(0.0,r),uTime)*0.12;",
    "  glow+=plasma(uv-vec2(0.0,r),uTime)*0.12;",
    "  glow+=plasma(uv+vec2(r),uTime)*0.08;",
    "  glow+=plasma(uv-vec2(r),uTime)*0.08;",
    "  glow+=plasma(uv+vec2(r,-r),uTime)*0.08;",
    "  glow+=plasma(uv+vec2(-r,r),uTime)*0.08;",
    "  float red=plasma(uv+vec2(uRgbShift,0.0),uTime);",
    "  float blue=plasma(uv-vec2(uRgbShift,0.0),uTime);",
    "  vec3 wave=uColor*(0.3+s*0.7+glow*uBloom*0.65);",
    "  wave+=(vec3(red,s,blue)-s)*0.42;",
    "  float edge=clamp(1.0-dot(vUv-0.5,vUv-0.5)*2.0,0.0,1.0);",
    "  float fade=mix(1.0,smoothstep(0.0,1.0,edge),uVignette);",
    "  float mask=clamp(s*0.82+glow*0.52,0.0,1.0)*fade;",
    "  float grain=hash21(gl_FragCoord.xy+vec2(fract(uTime)*173.0));",
    "  wave=max(wave*uBrightness,vec3(0.0));",
    "  vec3 c=mix(uBackgroundColor,wave,mask);",
    "  c+=(grain-0.5)*uNoise;",
    "  gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);",
    "}",
  ].join("\n");

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }
  var vs = compile(gl.VERTEX_SHADER, VERT),
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    canvas.remove();
    return;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    canvas.remove();
    return;
  }
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  var U = {};
  [
    "uResolution",
    "uTime",
    "uColor",
    "uBackgroundColor",
    "uCurvature",
    "uScanlineStrength",
    "uScanlineFrequency",
    "uWaveAmplitude",
    "uWaveFrequency",
    "uBloom",
    "uBloomRadius",
    "uNoise",
    "uVignette",
    "uBrightness",
    "uRgbShift",
    "uPointer",
    "uMouseStrength",
  ].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });

  // Dimmer and slower than the component's demo: it sits behind a headline.
  gl.uniform1f(U.uCurvature, 0.22);
  gl.uniform1f(U.uScanlineStrength, 0.18);
  gl.uniform1f(U.uScanlineFrequency, 260.0);
  gl.uniform1f(U.uWaveAmplitude, 0.28);
  gl.uniform1f(U.uWaveFrequency, 2.2);
  gl.uniform1f(U.uBloom, 1.2);
  gl.uniform1f(U.uBloomRadius, 1.0);
  gl.uniform1f(U.uNoise, 0.025);
  gl.uniform1f(U.uVignette, 0.45);
  gl.uniform1f(U.uRgbShift, 0.012);
  gl.uniform1f(U.uMouseStrength, 0.45);

  var css = getComputedStyle(document.documentElement);
  // Straight to display space, so the dark cells match --ground and the canvas has no edge.
  function put(u, name, fallback) {
    var v = (css.getPropertyValue(name) || "").trim() || fallback;
    var m = /^#?([0-9a-f]{6})$/i.exec(v);
    var n = m ? parseInt(m[1], 16) : parseInt(fallback.slice(1), 16);
    gl.uniform3f(u, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }
  var light = false;
  function theme() {
    put(U.uColor, "--accent", "#6aa6ff");
    put(U.uBackgroundColor, "--ground", "#0c0d11");
    light =
      getComputedStyle(hero).getPropertyValue("color-scheme").indexOf("light") > -1 ||
      /^#?f/i.test((css.getPropertyValue("--ground") || "").trim());
    /* On a light ground the phosphor has to be quiet or it looks like a fault. */
    gl.uniform1f(U.uBrightness, light ? 0.5 : 0.8);
    canvas.style.opacity = light ? "0.5" : "0.72";
  }
  theme();
  new MutationObserver(theme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: light)");
    (mq.addEventListener ? mq.addEventListener.bind(mq, "change") : mq.addListener.bind(mq))(theme);
  }

  // Drawn at 1x whatever the display: it is a soft background, and a retina buffer is
  // four times the fragments for something nobody looks straight at.
  function resize() {
    var w = Math.max(hero.clientWidth, 1),
      h = Math.max(hero.clientHeight, 1);
    // And capped: on a big screen it is stretched rather than drawn four times over.
    var k = Math.min(1, Math.sqrt(1.3e6 / (w * h)));
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
  }
  new ResizeObserver(resize).observe(hero);
  resize();

  var px = 0,
    py = 0,
    tx = 0,
    ty = 0;
  hero.addEventListener(
    "pointermove",
    function (e) {
      var r = hero.getBoundingClientRect();
      tx = ((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1;
      ty = -(((e.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1);
    },
    { passive: true },
  );
  hero.addEventListener("pointerleave", function () {
    tx = 0;
    ty = 0;
  });

  function draw(t) {
    gl.uniform1f(U.uTime, t);
    gl.uniform2f(U.uPointer, px, py);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* Reduced motion gets one still frame: the effect is there, it just holds. */
  if (slow.matches) {
    draw(8.0);
    return;
  }

  var seen = true;
  new IntersectionObserver(function (e) {
    var was = seen;
    seen = e[0].isIntersecting;
    if (seen && !was) requestAnimationFrame(loop);
  }).observe(hero);

  var time = 0,
    last = 0,
    prev = 0,
    INTERVAL = 1000 / 30;
  // Stops once the hero is off screen; the observer above starts it again.
  function loop(now) {
    if (!seen) return;
    requestAnimationFrame(loop);
    if (now - last < INTERVAL) return;
    last = now - ((now - last) % INTERVAL);
    time += Math.min((now - prev) / 1000, 0.1) * 0.35;
    prev = now;
    px += (tx - px) * 0.08;
    py += (ty - py) * 0.08;
    draw(time);
  }
  requestAnimationFrame(loop);
})();

// The window is drawn at 1000px; narrower than that it shrinks whole instead of being cut off.
// Without the script it scrolls sideways in its frame, which is the same window.
(function () {
  var win = document.querySelector(".win");
  var shot = win && win.parentElement;
  if (!shot || !("zoom" in win.style)) return;
  function fit() {
    var room = shot.clientWidth - parseFloat(getComputedStyle(shot).paddingLeft) * 2;
    win.style.zoom = room < 1000 ? String(room / 1000) : "";
  }
  window.addEventListener("resize", fit);
  fit();
})();

// Click a row and the detail pane follows. The one interaction in the mock window that is wired up.
(function () {
  var list = document.querySelector(".w-list");
  var dname = document.getElementById("w-dname");
  var ddesc = document.getElementById("w-ddesc");
  var target = document.getElementById("w-target");
  var route = document.getElementById("w-route");
  var reach = document.getElementById("w-reach");
  var cmdtext = document.getElementById("w-cmdtext");
  if (!list || !dname) return;
  var here = document.getElementById("w-here");
  var dbody = document.getElementById("w-dbody");
  var term = document.getElementById("w-term");
  var desk = document.getElementById("w-desk");
  var tabs = [].slice.call(document.querySelectorAll(".w-tab[data-tab]"));

  // The tabs: a session to watch, a desktop to look at. A click in the tree is how you get
  // back, as in the app.
  function show(which) {
    dbody.hidden = !!which;
    term.hidden = which !== "term";
    desk.hidden = which !== "desk";
    tabs.forEach(function (t) {
      t.classList.toggle("on", t.dataset.tab === which);
    });
    if (which === "term") play();
  }
  tabs.forEach(function (t) {
    t.addEventListener("click", function () {
      show(t.dataset.tab);
    });
  });

  // Typed once, the first time the tab is opened; with reduced motion it is simply there.
  var SESSION = [
    ["uptime", " 09:14:02 up 41 days,  3:12,  2 users,  load average: 0.08, 0.11, 0.09"],
    ["systemctl is-active nginx postgresql", "active\nactive"],
    ["df -h /srv | tail -1", "/dev/sda2        98G   31G   63G  33% /srv"],
  ];
  var PROMPT = '<span class="p">deploy@web</span>:<span class="d">~</span>$ ';
  var played = false;
  function play() {
    if (played) return;
    played = true;
    var pre = term.querySelector("pre");
    var done = "";
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var cursor = '<span class="cur"></span>';
    if (still) {
      SESSION.forEach(function (s) {
        done += PROMPT + s[0] + "\n" + '<span class="o">' + s[1] + "</span>\n";
      });
      pre.innerHTML = done + PROMPT + cursor;
      return;
    }
    var line = 0;
    (function next() {
      if (line === SESSION.length) {
        pre.innerHTML = done + PROMPT + cursor;
        return;
      }
      var cmd = SESSION[line][0],
        at = 0;
      (function type() {
        pre.innerHTML = done + PROMPT + cmd.slice(0, at) + cursor;
        if (at++ < cmd.length) return setTimeout(type, 38 + Math.random() * 50);
        setTimeout(function () {
          done += PROMPT + cmd + "\n" + '<span class="o">' + SESSION[line][1] + "</span>\n";
          line++;
          setTimeout(next, 500);
        }, 260);
      })();
    })();
  }

  function row(host, user, folder, ...more) {
    var rows = [["host", host]];
    if (user) rows.push(["user", user]);
    rows.push(...more);
    if (folder) rows.push(["in", folder]);
    return rows
      .map(function (r) {
        return '<div class="w-row"><dt>' + r[0] + "</dt><dd>" + r[1] + "</dd></div>";
      })
      .join("");
  }
  // A direct device has no route to draw; the app leaves the card out.
  function hops(chain, dest) {
    if (!chain.length) return null;
    var spans = ['<span><i class="pip"></i>this machine</span>'];
    chain.forEach(function (h) {
      spans.push('<span><i class="pip"></i>' + h + '<i class="arm">jump</i></span>');
    });
    spans.push('<span class="last"><i class="pip"></i>' + dest + "</span>");
    return spans.join("");
  }

  var DATA = {
    bastion: {
      desc: "the way into infra",
      target: row("bastion.example", "root", "infra", ["port", "2222"]),
      route: hops([], "root@bastion.example:2222"),
      reach: { ok: true, via: "this machine", ms: 9 },
      cmd: "ssh -p 2222 root@bastion.example",
    },
    web: {
      desc: "webserver, eu",
      target: row("10.0.0.4", "deploy", "prod / eu"),
      route: hops(["bastion.example:2222"], "deploy@10.0.0.4"),
      reach: { ok: true, via: "bastion.example:2222", ms: 19 },
      cmd: "ssh -J bastion.example:2222 deploy@10.0.0.4",
    },
    db: {
      on: "anna (2 h 10 min), jonas (42 min)",
      desc: "primary, replicas behind it",
      target: row("10.0.0.5", "root", "prod / eu"),
      route: hops(["bastion.example:2222", "deploy@10.0.0.4"], "root@10.0.0.5"),
      reach: { ok: true, via: "bastion.example:2222", ms: 24 },
      cmd: "ssh -J bastion.example:2222,deploy@10.0.0.4 root@10.0.0.5",
    },
    "staging-web": {
      vault: "mine",
      desc: "staging",
      target: row("10.0.0.60", "deploy", null),
      route: hops([], "deploy@10.0.0.60"),
      reach: { unknown: true },
      cmd: "ssh deploy@10.0.0.60",
    },
    nas: {
      desc: "Synology, backups land here",
      target: row("10.0.0.20", "root", "infra"),
      route: hops([], "root@10.0.0.20"),
      reach: { down: true },
      cmd: "ssh root@10.0.0.20",
    },
    hypervisor: {
      desc: "Proxmox host",
      target: row("10.0.0.30", "root", "infra"),
      route: hops([], "root@10.0.0.30"),
      reach: { ok: true, via: "this machine", ms: 4 },
      cmd: "ssh root@10.0.0.30",
    },
    gateway: {
      desc: "OPNsense, the edge",
      target: row("10.0.0.1", "root", "infra"),
      route: hops([], "root@10.0.0.1"),
      reach: { ok: true, via: "this machine", ms: 2 },
      cmd: "ssh root@10.0.0.1",
    },
    pi: {
      vault: "mine",
      desc: "homelab",
      target: row("10.0.0.40", "root", null),
      route: hops([], "root@10.0.0.40"),
      reach: { down: true },
      cmd: "ssh root@10.0.0.40",
    },
    "acme-app": {
      desc: "acme's app server",
      target: row("10.0.0.10", "deploy", "acme"),
      route: hops([], "deploy@10.0.0.10"),
      reach: { ok: true, via: "this machine", ms: 71 },
      cmd: "ssh deploy@10.0.0.10",
    },
    "acme-dc": {
      desc: "acme's domain controller",
      target: row("10.0.0.50", "administrator", "acme"),
      route: hops([], "administrator@10.0.0.50"),
      reach: { ok: true, via: "this machine", ms: 68 },
      cmd: "ssh administrator@10.0.0.50",
    },
  };

  // The pill beside the name says the milliseconds, so the card doesn't repeat them: the app's wide view.
  function reachHtml(r) {
    if (r.unknown) return '<span style="color:var(--ink-faint)">not checked</span>';
    if (r.down) return '<span style="color:var(--down)">no answer</span>';
    return '<span style="color:var(--up)">up</span> &middot; ' + r.via;
  }
  function pill(r) {
    if (r.unknown) return "";
    if (r.down) return '<span class="w-state down"><i></i>no answer</span>';
    return '<span class="w-state up"><i></i>up &middot; ' + r.ms + " ms</span>";
  }

  // Marks and the dock they raise, the same gesture as the app: cmd-click picks a row out,
  // shift-click takes the run between, a plain click drops the lot.
  var dock = document.getElementById("w-dock");
  var ICON = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>',
    users:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>',
    bcast:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  };

  function rows() {
    return [].slice.call(list.querySelectorAll(".w-jack"));
  }
  function paintDock() {
    var marks = rows().filter(function (r) {
      return r.hasAttribute("data-mark");
    });
    if (marks.length < 2) {
      dock.hidden = true;
      return;
    }
    // Only the ones patchbay would actually open a shell on, the way the app counts.
    var ssh = marks.filter(function (r) {
      return !r.querySelector(".w-web, .w-rdp");
    }).length;
    dock.innerHTML =
      '<span class="count"><b>' +
      marks.length +
      "</b> selected</span>" +
      (ssh > 1 ? '<span class="a">' + ICON.bcast + "Broadcast to " + ssh + "</span>" : "") +
      '<span class="a danger">' +
      ICON.del +
      "Delete " +
      marks.length +
      "</span>";
    dock.hidden = false;
  }

  list.addEventListener("click", function (e) {
    var jack = e.target.closest(".w-jack");
    // Clicking the space under the rows is clicking away: the marks go, the selection stays.
    if (!jack || !list.contains(jack)) {
      rows().forEach(function (r) {
        r.removeAttribute("data-mark");
      });
      return paintDock();
    }
    var name = jack.querySelector(".w-name").textContent;
    var d = DATA[name];
    if (!d) return;

    if (e.metaKey || e.ctrlKey) {
      // The selected row is marked along with the clicked one, so the dock counts every lit row.
      var sel = list.querySelector(".w-jack[data-sel]");
      if (!list.querySelector(".w-jack[data-mark]") && sel && sel !== jack) {
        sel.setAttribute("data-mark", "");
      }
      jack.toggleAttribute("data-mark");
      return paintDock();
    }
    if (e.shiftKey) {
      var all = rows();
      var from = all.indexOf(list.querySelector(".w-jack[data-sel]"));
      var to = all.indexOf(jack);
      if (from < 0) from = to;
      all.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(function (r) {
        r.setAttribute("data-mark", "");
      });
      return paintDock();
    }
    rows().forEach(function (r) {
      r.removeAttribute("data-mark");
    });
    paintDock();

    list.querySelectorAll(".w-jack[data-sel]").forEach(function (j) {
      j.removeAttribute("data-sel");
    });
    jack.setAttribute("data-sel", "");

    var os = jack.querySelector(".w-os");
    dname.innerHTML =
      '<span class="w-tile">' +
      os.innerHTML +
      "</span>" +
      name +
      (d.vault === "mine"
        ? '<span class="w-badge">' + ICON.user + "Mine</span>"
        : '<span class="w-badge team">' + ICON.users + "Team</span>") +
      pill(d.reach);
    dname.firstChild.style.color = os.style.color || "";
    ddesc.textContent = d.desc;
    target.innerHTML =
      d.target +
      '<div class="w-row"><dt>visible to</dt><dd>' +
      (d.vault === "mine" ? "only you" : "everyone on the list") +
      "</dd></div>";
    route.closest(".w-card").hidden = !d.route;
    if (d.route) route.innerHTML = d.route;
    reach.innerHTML = reachHtml(d.reach);
    cmdtext.textContent = d.cmd;
    here.hidden = !d.on;
    if (d.on) here.textContent = "Connected: " + d.on;
    show(null);
  });
})();

// Mirrors hops() and ssh_args() in src-tauri/src/patchbay.rs. A test there pins this config to
// this argv, so a change to the flag order fails the build naming this page.
(function () {
  var out = document.getElementById("argv");
  var why = document.getElementById("why");
  if (!out) return;
  var fields = [].slice.call(document.querySelectorAll("[data-f]"));
  if (!fields.length) return;

  var unquote = function (v) {
    return v.trim().replace(/^"|"$/g, "");
  };

  function read() {
    var j = { acme: {}, bastion: {}, db: {} };
    fields.forEach(function (el) {
      var parts = el.dataset.f.split(".");
      j[parts[0]][parts[1]] = unquote(el.textContent);
    });
    ["bastion", "db"].forEach(function (n) {
      if (!j[n].user) j[n].user = j.acme.user; // [folder.acme], lent to both
    });
    return j;
  }

  var spec = function (k) {
    return k.user ? k.user + "@" + k.host : k.host;
  };

  // Walks jump outward from the target, guards against a loop, then reverses: ssh -J dials
  // the outermost bastion first.
  function hops(name, j) {
    var out = [],
      seen = {},
      hop = j[name] && j[name].jump;
    seen[name] = 1;
    while (hop) {
      if (seen[hop]) return { err: 'jump loop through "' + hop + '"' };
      seen[hop] = 1;
      var via = j[hop];
      if (!via) {
        out.push(hop);
        break;
      } // not a jack: a raw ssh spec
      out.push(spec(via) + (via.port ? ":" + via.port : ""));
      hop = via.jump;
    }
    return { hops: out.reverse() };
  }

  // Everything below reaches innerHTML, and every value was typed into the panel by the reader.
  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function render() {
    var j = read(),
      chain = hops("db", j);
    if (chain.err) {
      out.innerHTML = '<span class="bad">' + esc(chain.err) + "</span>";
      why.innerHTML = "";
      return;
    }
    var html = '<span class="cmd">ssh</span> ';
    if (chain.hops.length)
      html += '<span class="f-chain">-J ' + esc(chain.hops.join(",")) + "</span> ";
    if (j.db.port) html += "-p " + esc(j.db.port) + " ";
    if (j.db.forward) html += '<span class="f-forward">-L ' + esc(j.db.forward) + "</span> ";
    var inherited = !fields.filter(function (e) {
      return e.dataset.f === "db.user";
    }).length;
    html +=
      inherited && j.db.user
        ? '<span><span class="f-default">' +
          esc(j.db.user) +
          "@</span>" +
          esc(j.db.host) +
          "</span>"
        : "<span>" + esc(spec(j.db)) + "</span>";
    out.innerHTML = html;

    // The same command in words, a line per part that is there.
    var rows = [];
    if (chain.hops.length)
      rows.push(["f-chain", "-J", "Goes through " + chain.hops.join(", then ") + " first."]);
    if (j.db.forward) {
      var f = /^(\d+):(.+:\d+)$/.exec(j.db.forward);
      rows.push([
        "f-forward",
        "-L",
        f ? "Port " + f[1] + " on your machine reaches " + f[2] + " on db." : "Opens a tunnel.",
      ]);
    }
    if (inherited && j.db.user)
      rows.push(["f-default", j.db.user + "@", "Set once on the folder, used by both devices."]);
    rows.push(["cmd", "ssh", "The one you already have, with your keys and your settings."]);
    why.innerHTML = rows
      .map(function (r) {
        return '<dt class="' + r[0] + '">' + esc(r[1]) + "</dt><dd>" + esc(r[2]) + "</dd>";
      })
      .join("");
  }

  fields.forEach(function (el) {
    // A click on the quotes around a value lands in the value.
    el.parentElement.addEventListener("mousedown", function (e) {
      if (e.target === el) return;
      e.preventDefault();
      el.focus();
    });
    el.addEventListener("input", render);
    // A value is one line; Enter would put a <br> in it.
    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        el.blur();
      }
    });
    el.addEventListener("paste", function (e) {
      e.preventDefault();
      document.execCommand(
        "insertText",
        false,
        (e.clipboardData || window.clipboardData).getData("text").replace(/\s+/g, " "),
      );
    });
  });
  render();
})();

// Floats the build matching this machine to the top. The others stay listed: the architecture
// check is a heuristic.
(function () {
  var menu = document.querySelector(".dlmenu");
  if (!menu) return;
  var ua = navigator.userAgent || "";
  var os = /Mac/.test(ua) ? "mac" : /Win/.test(ua) ? "win" : /Linux|X11/.test(ua) ? "deb" : "";
  if (!os) return;

  function macArch() {
    // Chromium reports the architecture; elsewhere the GPU string is the only tell.
    try {
      var gl = document.createElement("canvas").getContext("webgl");
      var ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
      var r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
      if (/Apple\s*(GPU|M\d)/i.test(r)) return "mac-arm";
      if (/Intel|Radeon|AMD/i.test(r)) return "mac-x64";
    } catch (e) {
      /* no webgl, no guess */
    }
    return "mac-arm";
  }

  if (os === "mac") {
    document.querySelectorAll("[data-mac]").forEach(function (el) {
      el.hidden = false;
    });
  }

  function mark(key) {
    var row = menu.querySelector('[data-for="' + key + '"]');
    if (!row) return;
    row.setAttribute("data-here", "");
    menu.insertBefore(row, menu.firstElementChild);
    // The buttons point at the releases page until the build is known, then straight at the file.
    document.querySelectorAll("[data-dl]").forEach(function (a) {
      a.href = row.href;
    });
  }

  if (os !== "mac") return mark(os);
  var hi = navigator.userAgentData && navigator.userAgentData.getHighEntropyValues;
  if (!hi) return mark(macArch());
  navigator.userAgentData
    .getHighEntropyValues(["architecture"])
    .then(function (v) {
      mark(v && v.architecture === "x86" ? "mac-x64" : "mac-arm");
    })
    .catch(function () {
      mark(macArch());
    });
})();

// What a Mac says on the first open, shown while the download runs: a browser marks the file, and
// the builds aren't notarized. The link never waits for this.
(function () {
  var box = document.getElementById("firstopen");
  if (!box || !box.showModal) return;
  document.addEventListener("click", function (e) {
    if (!e.target.closest('a[href$=".dmg"], [data-first-open]')) return;
    if (!box.open) box.showModal();
  });
  // A click on the backdrop reports the dialog as its target, so only the position tells.
  box.addEventListener("click", function (e) {
    var r = box.getBoundingClientRect();
    var inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (e.target === box && !inside) box.close();
  });
})();

document.querySelectorAll(".oneline").forEach(function (b) {
  var said = b.querySelector("span");
  b.addEventListener("click", function () {
    navigator.clipboard.writeText(b.querySelector("code").textContent).then(
      function () {
        said.textContent = "Copied";
        setTimeout(function () {
          said.textContent = "Copy";
        }, 1600);
      },
      function () {
        // Refused: select it instead, so ⌘C does.
        getSelection().selectAllChildren(b.querySelector("code"));
      },
    );
  });
});

// The changelog, fetched from the releases API when the section scrolls into view. Drafts are
// invisible without a token, so a release appears here when it is published.
(function () {
  var list = document.getElementById("log");
  var off = document.getElementById("log-off");
  if (!list) return;

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // The shape the app parses: bullets that wrap, `words` in backticks and **a lead** in
  // bold. Escaped first, so neither can carry markup of its own.
  var ALL = "https://github.com/pyvnoaim/patchbay/releases";
  // A big release is cut to its first few, or it pushes the other two off the screen.
  var SHOWN = 3;
  function bullets(body, url) {
    var items = [];
    (body || "").split("\n").forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.charAt(0) === "#") return;
      if (/^[-*] /.test(line)) items.push(line.slice(2));
      else if (items.length) items[items.length - 1] += " " + line;
      else items.push(line);
    });
    var more = items.length - SHOWN;
    var rest =
      more > 1 ? '<li class="more"><a href="' + esc(url) + '">and ' + more + " more</a></li>" : "";
    return (more > 1 ? items.slice(0, SHOWN) : items)
      .map(function (t) {
        return (
          "<li>" +
          esc(t)
            .replace(/`([^`]+)`/g, "<code>$1</code>")
            .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>") +
          "</li>"
        );
      })
      .join("")
      .concat(rest);
  }

  // Before the first release, and whenever the API can't be reached, the changelog file in
  // the repo is the same text a release is cut from - so the section has its own notes to
  // show rather than an empty column. `## 0.1.0 - 2026-09-07`, or `## Unreleased`.
  function fromChangelog(md) {
    var out = [];
    var at = null;
    md.split("\n").forEach(function (line) {
      var head = /^##\s+(.+?)\s*$/.exec(line);
      if (head) {
        var bits = head[1].split(" - ");
        at = { tag_name: bits[0], published_at: bits[1] || "", body: "" };
        out.push(at);
      } else if (at) {
        at.body += line + "\n";
      }
    });
    // An `## Unreleased` with nothing under it yet would spend one of the three rows.
    return out.filter(function (r) {
      return /^[-*] /m.test(r.body);
    });
  }

  var when = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" });

  function draw(releases) {
    var rows = releases
      .filter(function (r) {
        return !r.draft;
      })
      .slice(0, 3);
    if (!rows.length) throw new Error("nothing published yet");
    list.innerHTML = rows
      .map(function (r) {
        var notes = bullets(r.body, r.html_url || ALL);
        // An unreleased section has no date, and neither has one the API sends without.
        var day = r.published_at ? new Date(r.published_at) : null;
        var dated = day && !isNaN(day.getTime()) ? when.format(day) : "";
        return (
          '<li><div><span class="ver">' +
          esc(r.tag_name) +
          "</span>" +
          (dated ? '<span class="when">' + esc(dated) + "</span>" : "") +
          "</div>" +
          (notes ? "<ul>" + notes + "</ul>" : "<ul><li>No notes for this one.</li></ul>") +
          "</li>"
        );
      })
      .join("");
  }

  var asked = false;
  new IntersectionObserver(
    function (entries, self) {
      if (!entries[0].isIntersecting || asked) return;
      asked = true;
      self.disconnect();
      fetch("https://api.github.com/repos/pyvnoaim/patchbay/releases?per_page=4")
        .then(function (r) {
          return r.ok ? r.json() : Promise.reject(r.status);
        })
        .then(draw)
        .catch(function () {
          return fetch("https://raw.githubusercontent.com/pyvnoaim/patchbay/main/CHANGELOG.md")
            .then(function (r) {
              return r.ok ? r.text() : Promise.reject(r.status);
            })
            .then(function (md) {
              draw(fromChangelog(md));
            });
        })
        .then(function () {
          off.hidden = true;
        })
        .catch(function () {
          list.hidden = true;
        });
    },
    { rootMargin: "1200px" },
  ).observe(list);
})();

// Sections arrive rather than appear, one element at a time. The attribute is set here and never
// in the markup, so a blocked script never leaves the page blank.
(function () {
  if (!window.IntersectionObserver) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var io = new IntersectionObserver(
    function (entries, self) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        self.unobserve(e.target);
      });
      // Early and quick: the words are there by the time the eye is.
    },
    { rootMargin: "0px 0px -4% 0px" },
  );

  // The text column is opened up so its lines move one at a time; a picture moves as one thing.
  // A spec list's rows are content, so they are opened up too.
  function units(wrap, out) {
    Array.prototype.forEach.call(wrap.children, function (el) {
      if (el.matches(".body, .col")) units(el, out);
      else if (el.matches(".spec")) units(el, out);
      else out.push(el);
    });
    return out;
  }

  document.querySelectorAll(".band > .wrap, .close > .wrap").forEach(function (wrap) {
    units(wrap, []).forEach(function (el, i) {
      // A spec row given the picture's travel makes the list wobble, so the kind is named here.
      var visual = el.matches(".full, .xform, .sheet, figure, img");
      el.setAttribute("data-rise", visual ? "visual" : "");
      // Capped: past half a dozen beats a stagger reads as lag.
      el.style.setProperty("--rise-d", Math.min(i, 5) * 30 + "ms");
      io.observe(el);
    });
  });
})();

// The patch panel: their fields on the left, ours on the right, and a lead measured between each
// pair so it survives a resize and a late font. The password lead is left hanging on purpose.
// Both columns read as plain lists before this runs; this only ever adds.
(function () {
  var panel = document.querySelector(".patch");
  var svg = panel && panel.querySelector(".cables");
  if (!panel || !svg) return;

  var PAIRS = [
    ["uri", "host"],
    ["user", "who"],
    ["port", "rdp"],
    ["folder", "folders"],
  ];
  var NS = "http://www.w3.org/2000/svg";
  var slow = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var leads = [],
    loose = null,
    looseSocket = null,
    plug = null;

  function pin(name) {
    return panel.querySelector('[data-pin="' + name + '"]');
  }

  // The socket, in the panel's coordinates: the file's outer edge, halfway down the row.
  function socket(el, right) {
    var p = panel.getBoundingClientRect();
    // The file's edge, not the row's: a lead has to arrive at the panel's border.
    var r = el.getBoundingClientRect(),
      f = el.closest(".file").getBoundingClientRect();
    // The band rises in slightly scaled, and rects come scaled with it: back to layout pixels.
    var k = p.width / panel.offsetWidth || 1;
    return {
      x: ((right ? f.right : f.left) - p.left) / k,
      y: (r.top - p.top + r.height / 2) / k,
    };
  }

  // A real lead hangs a little, and leaves each socket horizontally.
  function curve(a, b) {
    var pull = Math.max((b.x - a.x) * 0.55, 26);
    var sag = Math.min(Math.abs(b.y - a.y) * 0.12 + 4, 26);
    return (
      "M" +
      a.x +
      " " +
      a.y +
      " C" +
      (a.x + pull) +
      " " +
      (a.y + sag) +
      " " +
      (b.x - pull) +
      " " +
      (b.y + sag) +
      " " +
      b.x +
      " " +
      b.y
    );
  }

  function draw() {
    var wide = panel.clientWidth > 0 && getComputedStyle(svg).display !== "none";
    if (!wide) return;
    svg.setAttribute("viewBox", "0 0 " + panel.clientWidth + " " + panel.clientHeight);
    svg.setAttribute("width", panel.clientWidth);
    svg.setAttribute("height", panel.clientHeight);

    leads.forEach(function (l) {
      var a = socket(l.from, true),
        b = socket(l.to, false);
      l.path.setAttribute("d", curve(a, b));
      l.pulse.setAttribute("d", curve(a, b));
      // Page pixels, not the path's own box: a level lead has no height to run a gradient over.
      fade.setAttribute("x1", a.x);
      fade.setAttribute("x2", b.x);
      l.a.setAttribute("cx", a.x);
      l.a.setAttribute("cy", a.y);
      l.b.setAttribute("cx", b.x);
      l.b.setAttribute("cy", b.y);
      var len = l.path.getTotalLength();
      l.len = len;
      l.path.style.strokeDasharray = len;
      // Held back until it is this lead's turn, unless motion is off.
      if (!l.anim) l.path.style.strokeDashoffset = slow || l.done ? 0 : len;
    });
    if (loose) {
      var a = socket(pin("pass"), true);
      looseSocket.setAttribute("cx", a.x);
      looseSocket.setAttribute("cy", a.y);
      var stop = { x: a.x + Math.min(panel.clientWidth * 0.16, 72), y: a.y + 14 };
      loose.setAttribute("d", curve(a, stop));
      plug.setAttribute("cx", stop.x);
      plug.setAttribute("cy", stop.y);
    }
  }

  function dot(cls) {
    var c = document.createElementNS(NS, "circle");
    c.setAttribute("class", cls);
    c.setAttribute("r", "3");
    svg.appendChild(c);
    return c;
  }

  // Grey where it leaves the old list, ours where it arrives.
  svg.innerHTML =
    '<linearGradient id="lead" gradientUnits="userSpaceOnUse"><stop class="s0" offset="0" />' +
    '<stop class="s1" offset="1" /></linearGradient>';
  var fade = svg.firstElementChild;

  PAIRS.forEach(function (p, i) {
    var from = pin(p[0]),
      to = pin(p[1]);
    if (!from || !to) return;
    var path = document.createElementNS(NS, "path");
    path.setAttribute("class", "lead");
    svg.appendChild(path);
    var pulse = document.createElementNS(NS, "path");
    pulse.setAttribute("class", "pulse");
    pulse.setAttribute("pathLength", "100");
    pulse.style.animationDelay = i * 0.35 + "s";
    svg.appendChild(pulse);
    leads.push({
      from: from,
      to: to,
      path: path,
      pulse: pulse,
      done: false,
      a: dot("socket"),
      b: dot("socket end"),
    });
  });
  if (pin("pass")) {
    loose = document.createElementNS(NS, "path");
    loose.setAttribute("class", "loose");
    svg.appendChild(loose);
    looseSocket = dot("socket");
    plug = dot("plug");
  }

  // One lead drawn in, its far end lit when it arrives. Animated rather than transitioned: a
  // transition needs a starting value from an earlier frame, and the first lead never had one.
  function plugIn(l, then) {
    l.done = true;
    l.from.classList.add("lit");
    l.a.classList.add("on");
    l.anim = l.path.animate([{ strokeDashoffset: l.len }, { strokeDashoffset: 0 }], {
      duration: 620,
      easing: "cubic-bezier(.22,.75,.28,1)",
      fill: "forwards",
    });
    // Before the animation ends: that easing spends its last third crawling the final pixel.
    setTimeout(function () {
      l.to.classList.add("lit");
      l.b.classList.add("on");
      then();
    }, 300);
  }

  var at = 0;
  function next() {
    if (at < leads.length) plugIn(leads[at++], next);
    else panel.classList.add("live");
  }

  new ResizeObserver(draw).observe(panel);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  draw();

  if (slow) {
    leads.forEach(function (l) {
      l.done = true;
      l.from.classList.add("lit");
      l.to.classList.add("lit");
      l.a.classList.add("on");
      l.b.classList.add("on");
    });
    panel.classList.add("live");
    return;
  }
  // Once, and it stays patched: a picture that keeps undoing itself says the wrong thing.
  new IntersectionObserver(
    function (e, self) {
      if (!e[0].isIntersecting) return;
      self.disconnect();
      // A beat before the first lead, so the band has landed before a cable draws across it.
      setTimeout(next, 500);
    },
    { threshold: 0.4 },
  ).observe(panel);
})();

// The masthead: flat over the hero, a dock once the page moves, and the link for the section in
// view lit. Without the script it stays flat, which still reads.
(function () {
  var top = document.querySelector(".top");
  if (!top) return;
  function onScroll() {
    top.toggleAttribute("data-scrolled", window.scrollY > 24);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var links = [].slice.call(top.querySelectorAll('nav a[href^="#"]'));
  if (!("IntersectionObserver" in window) || !links.length) return;
  var byId = {};
  links.forEach(function (a) {
    byId[a.getAttribute("href").slice(1)] = a;
  });
  // A section counts as current while it crosses a line a third of the way down the screen.
  var io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (e) {
        var a = byId[e.target.id];
        if (!a) return;
        if (e.isIntersecting) {
          links.forEach(function (l) {
            l.removeAttribute("aria-current");
          });
          a.setAttribute("aria-current", "true");
        } else a.removeAttribute("aria-current");
      });
    },
    { rootMargin: "-33% 0px -66% 0px" },
  );
  Object.keys(byId).forEach(function (id) {
    var el = document.getElementById(id);
    if (el) io.observe(el);
  });
})();

// The theme switch pins the opposite of what is showing, and remembers it. The colours follow
// from the attribute in CSS, and the plasma watches the same attribute. The footer has one, and
// the moon in the mock window's sidebar is one too, as it is in the app.
(function () {
  var btns = [].slice.call(document.querySelectorAll(".tg, .w-theme"));
  if (!btns.length) return;
  var root = document.documentElement;
  function showing() {
    return (
      root.getAttribute("data-theme") ||
      (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
    );
  }
  function label() {
    var say = showing() === "light" ? "Switch to dark theme" : "Switch to light theme";
    btns.forEach(function (b) {
      b.setAttribute("aria-label", say);
    });
  }
  function set(next) {
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch (e) {}
    label();
  }
  // A browser without view transitions, or a reader who asked for less motion, gets it at once.
  function flip() {
    var next = showing() === "light" ? "dark" : "light";
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || still) return set(next);
    var beam;
    var t = document.startViewTransition(function () {
      set(next);
      // The beam is its own layer, painted over the new page while it sweeps down.
      beam = document.createElement("div");
      beam.className = "fx-beam";
      document.body.appendChild(beam);
    });
    t.finished.then(function () {
      beam.remove();
    });
  }
  btns.forEach(function (b) {
    b.addEventListener("click", flip);
    // The mock's is a span, so Enter and Space are wired by hand.
    b.addEventListener("keydown", function (e) {
      if (b.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        flip();
      }
    });
  });
  label();
})();

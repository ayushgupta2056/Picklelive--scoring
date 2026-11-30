// Timeline (seconds). Voice starts at V; caption/scene times are voice times (take 1, measured via silencedetect).
const V = 0.6;
const CAPS = [
  [0.0, 3.84, "Still running your tournament on <em>paper scoresheets</em> and WhatsApp updates?"],
  [3.84, 5.18, "Meet <em>PickleLive</em>."],
  [5.18, 9.45, "It turns any team pickleball event into a <em>live, broadcast-quality show</em>."],
  [9.45, 11.28, "Referees score from <em>any phone</em>."],
  [11.28, 12.72, "One tap per rally."],
  [12.72, 16.16, "PickleLive handles the serve order, side outs and the score call."],
  [16.16, 17.45, "<em>No training needed.</em>"],
  [17.45, 20.84, "Every point lands instantly on the <em>big screen</em> at your venue."],
  [20.84, 22.81, "And on every <em>fan's phone</em>."],
  [22.81, 25.38, "One link. No app. No refresh."],
  [25.38, 29.70, "Behind the scenes, you set up categories, teams and the schedule <em>in minutes</em>."],
  [29.70, 34.13, "Age and gender rules are checked automatically, and no team is ever <em>double-booked</em>."],
  [34.13, 36.65, "Your <em>sponsors</em> get a screen worth watching."],
  [36.65, 39.50, "Your <em>players</em> get a tournament that feels pro."],
  [39.50, 40.42, "<em>PickleLive.</em>"],
  [40.42, 42.90, "Live team pickleball, point by point."],
  [42.90, 44.5, "<em>Book your demo today.</em>"],
];
const S = (t) => t + V;
const SCENES = [
  ["s-pain", 0, S(3.84)], ["s-meet", S(3.84), S(9.45)], ["s-ref", S(9.45), S(17.45)], ["s-tv", S(17.45), S(25.38)],
  ["s-org", S(25.38), S(29.7)], ["s-rules", S(29.7), S(34.13)], ["s-pro", S(34.13), S(39.5)], ["s-out", S(39.5), 999],
];
const ON = [
  ["b1", 0.35], ["b2", 0.95], ["b3", 1.6], ["b4", 2.2], ["b5", 2.8], ["pain-x", 3.45],
  ["m1", S(3.84)], ["m2", S(5.18)],
  ["c-r1", S(11.28)], ["c-r2", S(12.9)], ["c-r3", S(13.8)], ["c-r4", S(14.9)], ["c-r5", S(16.16)],
  ["fan", S(20.84)], ["c-t1", S(22.81)],
  ["c-u1", S(30.0)], ["c-u2", S(31.8)],
  ["c-p1", S(36.65)],
  ["o1", S(39.5)], ["o2", S(40.42)], ["o3", S(41.6)], ["o4", S(42.9)], ["o5", S(43.4)],
];
window.setSrc = (map) => { for (const [id, src] of Object.entries(map)) document.getElementById(id).src = src; };
window.startAd = () => {
  const t0 = performance.now();
  const cap = document.getElementById("cap");
  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    for (const [id, a, b] of SCENES) document.getElementById(id).classList.toggle("on", t >= a && t < b);
    for (const [id, a] of ON) document.getElementById(id).classList.toggle("on", t >= a);
    const c = CAPS.find(([a, b]) => t >= a + V && t < b + V);
    if (c) { if (cap.dataset.k !== String(c[0])) { cap.innerHTML = c[2]; cap.dataset.k = String(c[0]); } cap.classList.add("on"); } else cap.classList.remove("on");
    requestAnimationFrame(tick);
  };
  tick();
};

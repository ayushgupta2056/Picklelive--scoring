// Timeline in seconds. Voice starts at V; caption/scene times are voice times (measured with silencedetect).
const V = 0.6;
const CAPS = [
  [0.0, 5.12, "Five categories. Sixty pairs. Six courts. <em>And one whiteboard?</em>"],
  [5.12, 6.48, "Meet <em>PickleLive</em>."],
  [6.48, 11.45, "Built for <em>open pickleball tournaments</em>: singles, doubles, mixed and juniors."],
  [11.45, 14.42, "Add players and pairs to every category <em>in minutes</em>."],
  [14.42, 16.56, "Age and gender rules are <em>checked for you</em>."],
  [16.56, 20.49, "Groups, knockouts, byes and the full schedule? <em>One click.</em>"],
  [20.49, 24.15, "On court, referees just pick their <em>court</em>, the <em>category</em> and the <em>match</em>."],
  [24.15, 27.37, "One tap per rally. The score call is <em>automatic</em>."],
  [27.37, 29.96, "Your <em>big screen</em> shows every court, live."],
  [29.96, 34.12, "And fans follow every point on their phones. <em>One link. No app.</em>"],
  [34.12, 38.29, "Playing two categories? PickleLive never puts a player on <em>two courts at once</em>."],
  [38.29, 42.40, "<em>PickleLive.</em> Every court. Every category. Point by point."],
  [42.40, 44.6, "<em>Book your demo today.</em>"],
];
const S = (t) => t + V;
const SCENES = [
  ["s-pain", 0, S(5.12)], ["s-meet", S(5.12), S(11.45)], ["s-entries", S(11.45), S(16.56)], ["s-draws", S(16.56), S(20.49)],
  ["s-ref", S(20.49), S(27.37)], ["s-tv", S(27.37), S(29.96)], ["s-fan", S(29.96), S(34.12)], ["s-rules", S(34.12), S(38.29)], ["s-out", S(38.29), 999],
];
const ON = [
  ["b1", S(0.3)], ["b2", S(1.3)], ["b3", S(2.4)], ["b4", S(3.5)], ["pain-x", S(4.0)],
  ["m1", S(5.12)], ["m2", S(6.48)], ["k1", S(8.6)], ["k2", S(9.3)], ["k3", S(10.0)], ["k4", S(10.5)],
  ["c-e1", S(14.6)], ["c-e2", S(15.3)], ["c-d1", S(19.57)],
  ["ph2", S(24.0)], ["c-r1", S(24.15)], ["c-r2", S(25.55)],
  ["fan2", S(30.6)], ["fan3", S(31.3)], ["c-f1", S(32.48)],
  ["c-u1", S(34.2)], ["c-u2", S(35.6)],
  ["o1", S(38.29)], ["o2", S(39.17)], ["o3", S(41.1)], ["o4", S(42.4)], ["o5", S(42.9)],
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

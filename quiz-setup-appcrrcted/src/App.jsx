import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

const TYPES = {
  mcq: "MCQ",
  hint: "Hint round",
  image: "Image recognition",
  voice: "Voice recognition",
  reveal: "Reveal round (no timer)",
  pause: "Pause-timer round",
};
const norm = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
const timerText = (r) => (r.type === "reveal" ? "no timer" : `${r.timer_seconds} seconds each`);

export default function App() {
  const [view, setView] = useState("home");
  const [quizzes, setQuizzes] = useState([]);
  const [active, setActive] = useState(null);

  const load = async () => {
    const { data } = await supabase.from("quizzes").select("*").order("created_at", { ascending: false });
    setQuizzes(data || []);
  };
  useEffect(() => { load(); }, []);

  return (
    <>
      <header>
        <b onClick={() => { setView("home"); load(); }}>Quiz Setup App</b>
        {view === "home"
          ? <button className="ghost" onClick={() => setView("settings")}>Settings</button>
          : <button className="ghost" onClick={() => { setView("home"); load(); }}>Home</button>}
      </header>
      <main>
        {view === "home" && (
          <>
            {quizzes.length === 0 && <p className="muted" style={{ textAlign: "center" }}>No quizzes yet. Open Settings to add one.</p>}
            <div className="grid">
              {quizzes.map((q) => (
                <div key={q.id} className="quiz-card" tabIndex={0} role="button"
                  onClick={() => { setActive(q); setView("play"); }}
                  onKeyDown={(e) => e.key === "Enter" && (setActive(q), setView("play"))}>
                  <h2>{q.title}</h2>
                </div>
              ))}
            </div>
          </>
        )}
        {view === "settings" && <Settings onFinish={() => { load(); setView("home"); }} />}
        {view === "play" && <Play quiz={active} onExit={() => setView("home")} />}
      </main>
      <footer>© {new Date().getFullYear()} Khyathi Technologies. All rights reserved.</footer>
    </>
  );
}

/* ---------------- PLAY ---------------- */
function Play({ quiz, onExit }) {
  const [rounds, setRounds] = useState(null);
  const [roundId, setRoundId] = useState(null); // null = show round blocks
  const [started, setStarted] = useState(false);
  const [qi, setQi] = useState(0);
  const [done, setDone] = useState([]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("rounds").select("*, questions(*)").eq("quiz_id", quiz.id).order("position");
      setRounds((data || []).map((r) => ({ ...r, questions: (r.questions || []).sort((a, b) => a.position - b.position) })));
    })();
  }, [quiz.id]);

  if (!rounds) return <p>Loading…</p>;

  const round = rounds.find((r) => r.id === roundId);
  const backToRounds = () => { setRoundId(null); setStarted(false); setQi(0); };

  // 1) Round blocks
  if (!round)
    return (
      <>
        <h1 className="big-title">{quiz.title}</h1>
        {rounds.length === 0
          ? <p className="muted" style={{ textAlign: "center" }}>This quiz has no rounds yet.</p>
          : <p className="muted" style={{ textAlign: "center", marginBottom: 16 }}>Choose a round to play</p>}
        <div className="grid">
          {rounds.map((r) => {
            const n = r.questions.length;
            const open = () => n > 0 && setRoundId(r.id);
            return (
              <div key={r.id} className={"quiz-card round-card" + (n === 0 ? " disabled" : "")}
                tabIndex={n ? 0 : -1} role="button" aria-disabled={n === 0}
                onClick={open} onKeyDown={(e) => e.key === "Enter" && open()}>
                <div>
                  <h2>{r.title}</h2>
                  <p>{TYPES[r.type]}</p>
                  <p className="muted">{n === 0 ? "No questions yet" : `${n} ${n === 1 ? "question" : "questions"} · ${r.type === "reveal" ? "no timer" : r.timer_seconds + "s each"}`}</p>
                  {done.includes(r.id) && <span className="badge">✓ Completed</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="actions"><button className="ghost" onClick={onExit}>Back to home</button></div>
      </>
    );

  // 2) Round banner, then Start
  if (!started) {
    const n = round.questions.length;
    return (
      <>
        <h1 className="big-title">{quiz.title}</h1>
        <div className="round-banner">
          <h2>{round.title}</h2>
          <p>{TYPES[round.type]}</p>
          <p className="muted">{n} {n === 1 ? "question" : "questions"} · {timerText(round)}</p>
          <button onClick={() => setStarted(true)}>Start</button>
          <div><button className="ghost" style={{ marginTop: 12 }} onClick={backToRounds}>Back to rounds</button></div>
        </div>
      </>
    );
  }

  // 3) Questions of this round
  const q = round.questions[qi];
  return (
    <>
      <h1 className="big-title">{quiz.title}</h1>
      <p className="muted" style={{ textAlign: "center" }}>{round.title} · {TYPES[round.type]} · Question {qi + 1} of {round.questions.length}</p>
      <Question key={q.id} round={round} q={q}
        isLast={qi + 1 >= round.questions.length}
        onNext={() => {
          if (qi + 1 >= round.questions.length) { setDone((d) => (d.includes(round.id) ? d : [...d, round.id])); backToRounds(); }
          else setQi(qi + 1);
        }} />
    </>
  );
}

function Question({ round, q, onNext, isLast }) {
  const noTimer = round.type === "reveal";
  const canPause = round.type === "pause";
  const viewOnly = noTimer || canPause; // no options, no answer box: only "View answer"
  const hasInput = ["hint", "image", "voice"].includes(round.type);

  const [left, setLeft] = useState(round.timer_seconds);
  const [paused, setPaused] = useState(false);
  const [locked, setLocked] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [shown, setShown] = useState(false);
  const [sel, setSel] = useState(null);
  const [text, setText] = useState("");
  const [hintCount, setHintCount] = useState(0);
  const [listening, setListening] = useState(false);
  const hints = q.hints || []; // each hint is a string (text) or { img: url }
  const options = q.options || [];

  useEffect(() => {
    if (noTimer || locked || paused) return;
    if (left <= 0) { setLocked(true); setTimedOut(true); return; }
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left, locked, paused, noTimer]);

  const listen = () => {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return alert("Voice recognition is not supported in this browser. Please use Chrome.");
    const r = new R();
    r.lang = "en-IN";
    r.onresult = (e) => setText(e.results[0][0].transcript);
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  };

  const correct = round.type === "mcq" ? sel === q.answer : norm(text) === norm(q.answer);
  const showImage = q.image_url && (round.type === "image" || viewOnly);

  return (
    <>
      {!noTimer && (
        <div className={"timer" + (left <= 5 ? " low" : "")}>
          {left}s{paused && !locked && <span className="paused-tag"> · Paused</span>}
        </div>
      )}
      {timedOut && <div className="timeout">Time out! Click “View answer” to see the answer.</div>}
      {showImage && <img className="img" src={q.image_url} alt="Question" />}
      {round.type === "voice" && q.audio_url && (
        <div style={{ textAlign: "center", margin: "12px 0" }}>
          <audio controls src={q.audio_url} style={{ width: "100%", maxWidth: 420 }} />
        </div>
      )}
      <div className="q">{q.question}</div>

      {round.type === "mcq" && (
        <div className="opts">
          {options.map((o) => {
            let c = "opt";
            if (shown) c += o === q.answer ? " right" : o === sel ? " wrong" : "";
            else if (o === sel) c += " sel";
            return <button key={o} className={c} disabled={locked} onClick={() => setSel(o)}>{o}</button>;
          })}
        </div>
      )}

      {round.type === "hint" && (
        <div>
          {hints.slice(0, hintCount).map((h, k) => (
            <div className="hint" key={k}>
              <b>Hint {k + 1}</b>
              {typeof h === "string" ? <div>{h}</div> : <img src={h.img} alt={`Hint ${k + 1}`} />}
            </div>
          ))}
          {hintCount < hints.length && !locked && (
            <div className="actions"><button className="ghost" onClick={() => setHintCount(hintCount + 1)}>
              {hintCount === 0 ? "Show hint" : "Next hint"} ({hintCount}/{hints.length})</button></div>
          )}
        </div>
      )}

      {hasInput && (
        <div style={{ maxWidth: 480, margin: "16px auto 0" }}>
          <input placeholder="Type your answer" value={text} disabled={locked} onChange={(e) => setText(e.target.value)} />
          {round.type === "voice" && (
            <div className="actions"><button className="ghost" disabled={locked || listening} onClick={listen}>
              {listening ? "Listening…" : "Speak your answer"}</button></div>
          )}
        </div>
      )}

      {shown && (
        <p className="ans">
          Answer: <b>{q.answer}</b>
          {!viewOnly && <> — {correct ? <span style={{ color: "var(--ok)" }}>Correct</span> : <span style={{ color: "var(--bad)" }}>Not correct</span>}</>}
        </p>
      )}

      <div className="actions">
        {viewOnly ? (
          <>
            {canPause && !locked && (
              <button className="ghost" onClick={() => setPaused((p) => !p)}>{paused ? "Resume timer" : "Pause timer"}</button>
            )}
            {!shown && <button onClick={() => { setLocked(true); setShown(true); }}>View answer</button>}
            {shown && <button onClick={onNext}>{isLast ? "Finish round" : "Next"}</button>}
          </>
        ) : (
          <>
            {!locked && <button onClick={() => setLocked(true)}>Lock answer</button>}
            {locked && !shown && <button onClick={() => setShown(true)}>View answer</button>}
            {shown && <button onClick={onNext}>{isLast ? "Finish round" : "Next"}</button>}
          </>
        )}
      </div>
    </>
  );
}

/* ---------------- SETTINGS ---------------- */
function Settings({ onFinish }) {
  const [quizzes, setQuizzes] = useState([]);
  const [quiz, setQuiz] = useState(null);
  const [rounds, setRounds] = useState([]);
  const [round, setRound] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [after, setAfter] = useState(false);
  const [title, setTitle] = useState("");
  const [rf, setRf] = useState({ title: "", type: "mcq", timer_seconds: 30 });
  const blank = { question: "", options: ["", "", "", ""], answer: "", hintList: [], hintText: "", hintUrl: "", image_url: "", audio_url: "" };
  const [qf, setQf] = useState(blank);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const mediaRef = useRef(null);
  const chunksRef = useRef([]);

  const loadQuizzes = async () => setQuizzes((await supabase.from("quizzes").select("*").order("created_at", { ascending: false })).data || []);
  const loadRounds = async (id) => setRounds((await supabase.from("rounds").select("*").eq("quiz_id", id).order("position")).data || []);
  const loadQs = async (id) => setQuestions((await supabase.from("questions").select("*").eq("round_id", id).order("position")).data || []);
  useEffect(() => { loadQuizzes(); }, []);

  const addQuiz = async () => {
    if (!title.trim()) return;
    const { data, error } = await supabase.from("quizzes").insert({ title: title.trim() }).select().single();
    if (error) return alert(error.message);
    setTitle(""); loadQuizzes();
    setQuiz(data); setRound(null); setRounds([]); setAfter(false);
  };
  const delQuiz = async (id) => { if (!confirm("Delete this quiz and everything in it?")) return; await supabase.from("quizzes").delete().eq("id", id); setQuiz(null); setRound(null); loadQuizzes(); };
  const addRound = async () => {
    if (!rf.title.trim()) return;
    const timer = rf.type === "reveal" ? 0 : Number(rf.timer_seconds) || 30;
    const { data, error } = await supabase.from("rounds").insert({ title: rf.title.trim(), type: rf.type, timer_seconds: timer, quiz_id: quiz.id, position: rounds.length }).select().single();
    if (error) return alert(error.message);
    setRf({ ...rf, title: "" }); loadRounds(quiz.id);
    setRound(data); setQuestions([]); setQf(blank); setAfter(false);
  };
  const delRound = async (id) => { if (!confirm("Delete this round?")) return; await supabase.from("rounds").delete().eq("id", id); setRound(null); setAfter(false); loadRounds(quiz.id); };
  const updTimer = async (r, v) => { await supabase.from("rounds").update({ timer_seconds: Number(v) || 30 }).eq("id", r.id); loadRounds(quiz.id); };

  // Upload to a storage bucket. Returns the public URL; also stores it in qf[field] when a field is given.
  const upload = async (file, bucket, field) => {
    if (!file) return null;
    setUploading(true);
    const safe = file.name.replace(/[^\w.\-]/g, "_");
    const path = `${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
    setUploading(false);
    if (error) { alert(error.message); return null; }
    const url = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    if (field) setQf((f) => ({ ...f, [field]: url }));
    return url;
  };

  // Hint builder (hint rounds): each hint is text or an image, shown in this order
  const addTextHint = () => {
    const t = qf.hintText.trim();
    if (!t) return;
    setQf((f) => ({ ...f, hintList: [...f.hintList, t], hintText: "" }));
  };
  const addImageHintFile = async (file) => {
    const url = await upload(file, "quiz-images", null);
    if (url) setQf((f) => ({ ...f, hintList: [...f.hintList, { img: url }] }));
  };
  const addImageHintUrl = () => {
    const u = qf.hintUrl.trim();
    if (!u) return;
    setQf((f) => ({ ...f, hintList: [...f.hintList, { img: u }], hintUrl: "" }));
  };
  const removeHint = (k) => setQf((f) => ({ ...f, hintList: f.hintList.filter((_, i) => i !== k) }));
  const moveHint = (k, d) => setQf((f) => {
    const a = [...f.hintList]; const j = k + d;
    if (j < 0 || j >= a.length) return f;
    [a[k], a[j]] = [a[j], a[k]];
    return { ...f, hintList: a };
  });

  // Record audio with the microphone
  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return alert("Recording is not supported in this browser.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = (mr.mimeType || "audio/webm").split(";")[0];
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File([new Blob(chunksRef.current, { type })], `recording.${ext}`, { type });
        upload(file, "quiz-audio", "audio_url");
      };
      mediaRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      alert("Microphone permission denied.");
    }
  };
  const stopRec = () => { mediaRef.current?.stop(); setRecording(false); };

  const addQ = async () => {
    const t = round.type;
    const opts = qf.options.map((o) => o.trim()).filter(Boolean);
    if (!qf.question.trim() || !qf.answer.trim()) return alert("Question and answer are required.");
    if (t === "mcq" && (opts.length < 2 || !opts.includes(qf.answer.trim()))) return alert("Add at least 2 options; the answer must match one option.");
    if (t === "image" && !qf.image_url) return alert("Add an image.");
    if (t === "hint" && qf.hintList.length === 0) return alert("Add at least one hint (text or image).");
    if (uploading || recording) return alert("Please wait for the upload / recording to finish.");
    const withImage = t === "image" || t === "reveal" || t === "pause";
    const { error } = await supabase.from("questions").insert({
      round_id: round.id, question: qf.question.trim(), answer: qf.answer.trim(), position: questions.length,
      options: t === "mcq" ? opts : [],
      image_url: withImage && qf.image_url ? qf.image_url : null,
      audio_url: t === "voice" && qf.audio_url ? qf.audio_url : null,
      hints: t === "hint" ? qf.hintList : [],
    });
    if (error) return alert(error.message);
    setQf(blank); loadQs(round.id);
    setAfter(true);
  };
  const delQ = async (id) => { await supabase.from("questions").delete().eq("id", id); loadQs(round.id); };

  return (
    <>
      <h2>Settings</h2>
      <div className="panel">
        <h3>Step 1: Add a quiz</h3>
        <div className="row"><input placeholder="New quiz name" value={title} onChange={(e) => setTitle(e.target.value)} style={{ flex: 1 }} /><button onClick={addQuiz}>Add quiz</button></div>
        {quizzes.map((q) => (
          <div className="row" key={q.id}>
            <span style={{ fontWeight: quiz?.id === q.id ? 800 : 400 }}>{q.title}</span>
            <span><button className="ghost" onClick={() => { setQuiz(q); setRound(null); setAfter(false); loadRounds(q.id); }}>Manage rounds</button>{" "}
              <button className="del" onClick={() => delQuiz(q.id)}>Delete</button></span>
          </div>
        ))}
      </div>

      {quiz && (
        <div className="panel">
          <h3>Step 2: Add rounds to “{quiz.title}”</h3>
          <input placeholder="Round name" value={rf.title} onChange={(e) => setRf({ ...rf, title: e.target.value })} />
          <select value={rf.type} onChange={(e) => setRf({ ...rf, type: e.target.value })}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {rf.type === "reveal" ? (
            <p className="muted">This round has no timer. Players only click “View answer”.</p>
          ) : (
            <>
              <label className="muted">Timer per question (seconds)</label>
              <input type="number" min="5" value={rf.timer_seconds} onChange={(e) => setRf({ ...rf, timer_seconds: e.target.value })} />
            </>
          )}
          <button onClick={addRound}>Add round</button>
          {rounds.map((r) => (
            <div className="row" key={r.id}>
              <span>{r.title} <span className="muted">({TYPES[r.type]})</span></span>
              <span>
                {r.type !== "reveal" && (
                  <input type="number" min="5" defaultValue={r.timer_seconds} style={{ width: 80, margin: 0 }} aria-label="Timer seconds"
                    onBlur={(e) => Number(e.target.value) !== r.timer_seconds && updTimer(r, e.target.value)} />
                )}{" "}
                <button className="ghost" onClick={() => { setRound(r); setAfter(false); loadQs(r.id); setQf(blank); }}>Questions</button>{" "}
                <button className="del" onClick={() => delRound(r.id)}>Delete</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {round && (
        <div className="panel">
          <h3>Step 3: Add questions to “{round.title}” ({TYPES[round.type]})</h3>

          {after ? (
            <>
              <p className="ans">Question added. {questions.length} in this round so far.</p>
              <div className="actions">
                <button onClick={() => setAfter(false)}>Add next question</button>
                <button className="ghost" onClick={() => { setAfter(false); setRound(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Next round</button>
                <button className="ghost" onClick={onFinish}>Finish setup</button>
              </div>
            </>
          ) : (
            <>
              <input placeholder={round.type === "voice" ? "Prompt, e.g. Say the capital of India" : "Question"} value={qf.question} onChange={(e) => setQf({ ...qf, question: e.target.value })} />
              {round.type === "mcq" && qf.options.map((o, k) => (
                <input key={k} placeholder={`Option ${k + 1}`} value={o} onChange={(e) => { const op = [...qf.options]; op[k] = e.target.value; setQf({ ...qf, options: op }); }} />
              ))}

              {round.type === "hint" && (
                <div className="hint-builder">
                  <label className="muted">Hints (shown one by one, in this order)</label>
                  {qf.hintList.map((h, k) => (
                    <div className="row hint-item" key={k}>
                      <span>
                        <b>Hint {k + 1}: </b>
                        {typeof h === "string" ? h : <img src={h.img} alt={`Hint ${k + 1}`} style={{ maxHeight: 60, borderRadius: 6, verticalAlign: "middle" }} />}
                      </span>
                      <span>
                        <button className="ghost" style={{ padding: "4px 10px" }} onClick={() => moveHint(k, -1)} disabled={k === 0} aria-label="Move up">↑</button>{" "}
                        <button className="ghost" style={{ padding: "4px 10px" }} onClick={() => moveHint(k, 1)} disabled={k === qf.hintList.length - 1} aria-label="Move down">↓</button>{" "}
                        <button className="del" onClick={() => removeHint(k)}>Remove</button>
                      </span>
                    </div>
                  ))}

                  <input placeholder="Type a text hint" value={qf.hintText} onChange={(e) => setQf({ ...qf, hintText: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && addTextHint()} />
                  <button className="ghost" onClick={addTextHint}>+ Add text hint</button>

                  <label className="muted" style={{ display: "block", marginTop: 14 }}>Image hint: upload a picture</label>
                  <input type="file" accept="image/*" onChange={(e) => { addImageHintFile(e.target.files[0]); e.target.value = ""; }} />
                  <input placeholder="…or paste image URL" value={qf.hintUrl} onChange={(e) => setQf({ ...qf, hintUrl: e.target.value })} />
                  <button className="ghost" onClick={addImageHintUrl}>+ Add image hint from URL</button>
                  {uploading && <p className="muted">Uploading…</p>}
                </div>
              )}

              {(round.type === "image" || round.type === "reveal" || round.type === "pause") && (
                <>
                  <label className="muted">{round.type === "image" ? "Upload image" : "Image (optional)"}</label>
                  <input type="file" accept="image/*" onChange={(e) => upload(e.target.files[0], "quiz-images", "image_url")} />
                  <input placeholder="…or paste image URL" value={qf.image_url} onChange={(e) => setQf({ ...qf, image_url: e.target.value })} />
                  {uploading && <p className="muted">Uploading…</p>}
                  {qf.image_url && (
                    <div style={{ margin: "8px 0" }}>
                      <img src={qf.image_url} alt="Preview" style={{ maxWidth: 240, maxHeight: 180, borderRadius: 8, display: "block", marginBottom: 8 }} />
                      {round.type !== "image" && <button className="del" onClick={() => setQf({ ...qf, image_url: "" })}>Remove image</button>}
                    </div>
                  )}
                </>
              )}

              {round.type === "voice" && (
                <>
                  <label className="muted">Audio clip (optional): upload or record</label>
                  <input type="file" accept="audio/*" onChange={(e) => upload(e.target.files[0], "quiz-audio", "audio_url")} />
                  <div className="actions">
                    {!recording
                      ? <button className="ghost" onClick={startRec}>● Record voice</button>
                      : <button className="del" onClick={stopRec}>■ Stop recording</button>}
                  </div>
                  {recording && <p className="muted">Recording…</p>}
                  {uploading && <p className="muted">Uploading…</p>}
                  {qf.audio_url && (
                    <div style={{ margin: "8px 0" }}>
                      <audio controls src={qf.audio_url} style={{ width: "100%" }} />
                      <button className="del" onClick={() => setQf({ ...qf, audio_url: "" })}>Remove audio</button>
                    </div>
                  )}
                </>
              )}

              <input placeholder={round.type === "mcq" ? "Correct answer (same text as an option)" : "Correct answer"} value={qf.answer} onChange={(e) => setQf({ ...qf, answer: e.target.value })} />
              <button onClick={addQ} disabled={uploading || recording}>Add question</button>
            </>
          )}

          {questions.map((q) => (
            <div className="row" key={q.id}><span>{q.question} <span className="muted">→ {q.answer}</span></span><button className="del" onClick={() => delQ(q.id)}>Delete</button></div>
          ))}
        </div>
      )}
    </>
  );
}
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const TYPES = { mcq: "MCQ", hint: "Hint round", image: "Image recognition", voice: "Voice recognition" };
const norm = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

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
        {view === "settings" && <Settings />}
        {view === "play" && <Play quiz={active} onExit={() => setView("home")} />}
      </main>
      <footer>© {new Date().getFullYear()} Khyathi Technologies. All rights reserved.</footer>
    </>
  );
}

/* ---------------- PLAY ---------------- */
function Play({ quiz, onExit }) {
  const [items, setItems] = useState(null);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("rounds").select("*, questions(*)").eq("quiz_id", quiz.id).order("position");
      const list = [];
      (data || []).forEach((r) => (r.questions || []).sort((a, b) => a.position - b.position).forEach((q) => list.push({ round: r, q })));
      setItems(list);
    })();
  }, [quiz.id]);

  if (!items) return <p>Loading…</p>;
  if (items.length === 0) return <><h1 className="big-title">{quiz.title}</h1><p className="muted" style={{ textAlign: "center" }}>This quiz has no questions yet.</p></>;
  if (i >= items.length)
    return (
      <>
        <h1 className="big-title">{quiz.title}</h1>
        <p className="ans">You scored {score} out of {items.length}</p>
        <div className="actions"><button onClick={onExit}>Back to home</button></div>
      </>
    );
  const { round, q } = items[i];
  return (
    <>
      <h1 className="big-title">{quiz.title}</h1>
      <p className="muted" style={{ textAlign: "center" }}>{round.title} · {TYPES[round.type]} · Question {i + 1} of {items.length}</p>
      <Question key={q.id} round={round} q={q}
        onNext={(ok) => { if (ok) setScore((s) => s + 1); setI(i + 1); }} />
    </>
  );
}

function Question({ round, q, onNext }) {
  const [left, setLeft] = useState(round.timer_seconds);
  const [locked, setLocked] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [shown, setShown] = useState(false);
  const [sel, setSel] = useState(null);
  const [text, setText] = useState("");
  const [hintCount, setHintCount] = useState(0);
  const [listening, setListening] = useState(false);
  const hints = q.hints || [];
  const options = q.options || [];

  useEffect(() => {
    if (locked) return;
    if (left <= 0) { setLocked(true); setTimedOut(true); return; }
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left, locked]);

  const listen = () => {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return alert("Voice recognition is not supported in this browser. Please use Chrome.");
    const r = new R();
    r.lang = "en-IN";
    r.onresult = (e) => setText(e.results[0][0].transcript);
    r.onend = () => setListening(false);
    setListening(true);
    r.start();
  };

  const correct = round.type === "mcq" ? sel === q.answer : norm(text) === norm(q.answer);

  return (
    <>
      <div className={"timer" + (left <= 5 ? " low" : "")}>{left}s</div>
      {timedOut && <div className="timeout">Time out! Click “View answer” to see the answer.</div>}
      {round.type === "image" && q.image_url && <img className="img" src={q.image_url} alt="Identify this" />}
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
          {hints.slice(0, hintCount).map((h, k) => <div className="hint" key={k}>Hint {k + 1}: {h}</div>)}
          {hintCount < hints.length && !locked && (
            <div className="actions"><button className="ghost" onClick={() => setHintCount(hintCount + 1)}>
              {hintCount === 0 ? "Show hint" : "Next hint"} ({hintCount}/{hints.length})</button></div>
          )}
        </div>
      )}

      {round.type !== "mcq" && (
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
          Answer: <b>{q.answer}</b> — {correct ? <span style={{ color: "var(--ok)" }}>Correct</span> : <span style={{ color: "var(--bad)" }}>Not correct</span>}
        </p>
      )}

      <div className="actions">
        {!locked && <button onClick={() => setLocked(true)}>Lock answer</button>}
        {locked && !shown && <button onClick={() => setShown(true)}>View answer</button>}
        {shown && <button onClick={() => onNext(correct)}>Next</button>}
      </div>
    </>
  );
}

/* ---------------- SETTINGS ---------------- */
function Settings() {
  const [quizzes, setQuizzes] = useState([]);
  const [quiz, setQuiz] = useState(null);
  const [rounds, setRounds] = useState([]);
  const [round, setRound] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [title, setTitle] = useState("");
  const [rf, setRf] = useState({ title: "", type: "mcq", timer_seconds: 30 });
  const blank = { question: "", options: ["", "", "", ""], answer: "", hints: "", image_url: "" };
  const [qf, setQf] = useState(blank);

  const loadQuizzes = async () => setQuizzes((await supabase.from("quizzes").select("*").order("created_at", { ascending: false })).data || []);
  const loadRounds = async (id) => setRounds((await supabase.from("rounds").select("*").eq("quiz_id", id).order("position")).data || []);
  const loadQs = async (id) => setQuestions((await supabase.from("questions").select("*").eq("round_id", id).order("position")).data || []);
  useEffect(() => { loadQuizzes(); }, []);

  const addQuiz = async () => { if (!title.trim()) return; await supabase.from("quizzes").insert({ title: title.trim() }); setTitle(""); loadQuizzes(); };
  const delQuiz = async (id) => { if (!confirm("Delete this quiz and everything in it?")) return; await supabase.from("quizzes").delete().eq("id", id); setQuiz(null); setRound(null); loadQuizzes(); };
  const addRound = async () => {
    if (!rf.title.trim()) return;
    await supabase.from("rounds").insert({ ...rf, timer_seconds: Number(rf.timer_seconds) || 30, quiz_id: quiz.id, position: rounds.length });
    setRf({ ...rf, title: "" }); loadRounds(quiz.id);
  };
  const delRound = async (id) => { if (!confirm("Delete this round?")) return; await supabase.from("rounds").delete().eq("id", id); setRound(null); loadRounds(quiz.id); };
  const updTimer = async (r, v) => { await supabase.from("rounds").update({ timer_seconds: Number(v) || 30 }).eq("id", r.id); loadRounds(quiz.id); };

  const upload = async (file) => {
    if (!file) return;
    const path = `${Date.now()}-${file.name.replace(/\s+/g, "_")}`;
    const { error } = await supabase.storage.from("quiz-images").upload(path, file);
    if (error) return alert(error.message);
    setQf((f) => ({ ...f, image_url: supabase.storage.from("quiz-images").getPublicUrl(path).data.publicUrl }));
  };
  const addQ = async () => {
    const t = round.type;
    const opts = qf.options.map((o) => o.trim()).filter(Boolean);
    if (!qf.question.trim() || !qf.answer.trim()) return alert("Question and answer are required.");
    if (t === "mcq" && (opts.length < 2 || !opts.includes(qf.answer.trim()))) return alert("Add at least 2 options; the answer must match one option.");
    if (t === "image" && !qf.image_url) return alert("Add an image.");
    await supabase.from("questions").insert({
      round_id: round.id, question: qf.question.trim(), answer: qf.answer.trim(), position: questions.length,
      options: t === "mcq" ? opts : [], image_url: t === "image" ? qf.image_url : null,
      hints: t === "hint" ? qf.hints.split("\n").map((h) => h.trim()).filter(Boolean) : [],
    });
    setQf(blank); loadQs(round.id);
  };
  const delQ = async (id) => { await supabase.from("questions").delete().eq("id", id); loadQs(round.id); };

  return (
    <>
      <h2>Settings</h2>
      <div className="panel">
        <h3>Quizzes</h3>
        <div className="row"><input placeholder="New quiz name" value={title} onChange={(e) => setTitle(e.target.value)} style={{ flex: 1 }} /><button onClick={addQuiz}>Add quiz</button></div>
        {quizzes.map((q) => (
          <div className="row" key={q.id}>
            <span style={{ fontWeight: quiz?.id === q.id ? 800 : 400 }}>{q.title}</span>
            <span><button className="ghost" onClick={() => { setQuiz(q); setRound(null); loadRounds(q.id); }}>Manage rounds</button>{" "}
              <button className="del" onClick={() => delQuiz(q.id)}>Delete</button></span>
          </div>
        ))}
      </div>

      {quiz && (
        <div className="panel">
          <h3>Rounds in “{quiz.title}”</h3>
          <input placeholder="Round name" value={rf.title} onChange={(e) => setRf({ ...rf, title: e.target.value })} />
          <select value={rf.type} onChange={(e) => setRf({ ...rf, type: e.target.value })}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="muted">Timer per question (seconds)</label>
          <input type="number" min="5" value={rf.timer_seconds} onChange={(e) => setRf({ ...rf, timer_seconds: e.target.value })} />
          <button onClick={addRound}>Add round</button>
          {rounds.map((r) => (
            <div className="row" key={r.id}>
              <span>{r.title} <span className="muted">({TYPES[r.type]})</span></span>
              <span>
                <input type="number" min="5" defaultValue={r.timer_seconds} style={{ width: 80, margin: 0 }} aria-label="Timer seconds"
                  onBlur={(e) => Number(e.target.value) !== r.timer_seconds && updTimer(r, e.target.value)} />{" "}
                <button className="ghost" onClick={() => { setRound(r); loadQs(r.id); setQf(blank); }}>Questions</button>{" "}
                <button className="del" onClick={() => delRound(r.id)}>Delete</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {round && (
        <div className="panel">
          <h3>Questions in “{round.title}” ({TYPES[round.type]})</h3>
          <input placeholder={round.type === "voice" ? "Prompt, e.g. Say the capital of India" : "Question"} value={qf.question} onChange={(e) => setQf({ ...qf, question: e.target.value })} />
          {round.type === "mcq" && qf.options.map((o, k) => (
            <input key={k} placeholder={`Option ${k + 1}`} value={o} onChange={(e) => { const op = [...qf.options]; op[k] = e.target.value; setQf({ ...qf, options: op }); }} />
          ))}
          {round.type === "hint" && <textarea rows={4} placeholder="Hints, one per line (shown one by one)" value={qf.hints} onChange={(e) => setQf({ ...qf, hints: e.target.value })} />}
          {round.type === "image" && (
            <>
              <input type="file" accept="image/*" onChange={(e) => upload(e.target.files[0])} />
              <input placeholder="…or paste image URL" value={qf.image_url} onChange={(e) => setQf({ ...qf, image_url: e.target.value })} />
            </>
          )}
          <input placeholder={round.type === "mcq" ? "Correct answer (same text as an option)" : "Correct answer"} value={qf.answer} onChange={(e) => setQf({ ...qf, answer: e.target.value })} />
          <button onClick={addQ}>Add question</button>
          {questions.map((q) => (
            <div className="row" key={q.id}><span>{q.question} <span className="muted">→ {q.answer}</span></span><button className="del" onClick={() => delQ(q.id)}>Delete</button></div>
          ))}
        </div>
      )}
    </>
  );
}

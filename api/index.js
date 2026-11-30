const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const DB_FILE = path.join(__dirname, "../backend/db.json");
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, "../frontend")));

function readDB() {
  if (!fs.existsSync(DB_FILE)) return { usuarios: [], pacientes: [], triagens: [], consultas: [], chamadasTV: [], estoque: [], movimentacoes: [] };
  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  db.usuarios ||= [];
  db.pacientes ||= [];
  db.triagens ||= [];
  db.consultas ||= [];
  db.chamadasTV ||= [];
  db.estoque ||= [];
  db.movimentacoes ||= [];
  return db;
}

function writeDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

app.post("/login", (req, res) => {
  try {
    const user = readDB().usuarios.find(u => u.usuario === req.body?.usuario && u.senha === req.body?.senha);
    if (!user) return res.status(401).json({ erro: "Login inválido" });
    res.json({ id: user.id, usuario: user.usuario, tipo: user.tipo });
  } catch (error) {
    console.error("Erro ao realizar login:", error);
    res.status(500).json({ erro: "Não foi possível realizar o login." });
  }
});

app.post("/usuarios", (req, res) => {
  try {
    const db = readDB();
    const { usuario, senha, tipo } = req.body || {};
    if (typeof usuario !== "string" || !usuario.trim() || typeof senha !== "string" || !senha.trim() || !["atendimento", "triagem", "medico"].includes(tipo)) return res.status(400).json({ erro: "Preencha os campos corretamente e selecione um setor válido." });
    const nomeUsuario = usuario.trim();
    if (db.usuarios.some(u => u.usuario.toLowerCase() === nomeUsuario.toLowerCase())) return res.status(409).json({ erro: "Esse usuário já está cadastrado." });
    const novo = { id: Date.now(), usuario: nomeUsuario, senha, tipo };
    db.usuarios.push(novo);
    writeDB(db);
    res.status(201).json({ mensagem: "Usuário cadastrado com sucesso!", usuario: { id: novo.id, usuario: novo.usuario, tipo: novo.tipo } });
  } catch (error) {
    console.error("Erro ao cadastrar usuário:", error);
    res.status(500).json({ erro: "Erro ao salvar o usuário." });
  }
});

app.get("/usuarios", (req, res) => {
  try { res.json(readDB().usuarios.map(({ id, usuario, tipo }) => ({ id, usuario, tipo }))); }
  catch (error) { res.status(500).json({ erro: "Erro ao carregar os usuários." }); }
});

app.get("/pacientes", (req, res) => {
  try { res.json(readDB().pacientes.filter(p => p.status === "triagem")); }
  catch (error) { res.status(500).json({ erro: "Erro ao carregar os pacientes." }); }
});

app.post("/atendimento", (req, res) => {
  try {
    const db = readDB();
    const patient = { id: Date.now(), nome: req.body?.nome, cpf: req.body?.cpf, tipo: req.body?.tipo, status: "triagem", createdAt: new Date().toISOString() };
    db.pacientes.push(patient);
    writeDB(db);
    res.status(201).json(patient);
  } catch (error) {
    console.error("Erro ao cadastrar paciente:", error);
    res.status(500).json({ erro: "Não foi possível cadastrar o paciente." });
  }
});

app.post("/tv/chamada", (req, res) => {
  try {
    const db = readDB();
    const patient = db.pacientes.find(p => String(p.id) === String(req.body?.pacienteId));
    if (!patient) return res.status(404).json({ erro: "Paciente não encontrado na fila." });
    const last = db.chamadasTV[0];
    const call = { id: Date.now(), paciente: patient.nome || "Paciente sem nome", tipo: patient.tipo || "", localTipo: "GUICHÊ", localNumero: last ? Number(last.localNumero) % 99 + 1 : 1, createdAt: new Date().toISOString() };
    db.chamadasTV = [call, ...db.chamadasTV].slice(0, 10);
    writeDB(db);
    res.status(201).json({ chamada: call });
  } catch (error) {
    console.error("Erro ao registrar chamada da TV:", error);
    res.status(500).json({ erro: "Não foi possível registrar a chamada." });
  }
});

app.get("/tv/chamada", (req, res) => {
  try { const calls = readDB().chamadasTV; res.json({ chamada: calls[0] || null, historico: calls.slice(1, 5) }); }
  catch (error) { res.status(500).json({ erro: "Não foi possível carregar as chamadas." }); }
});

app.post("/triagem", (req, res) => {
  try {
    const db = readDB();
    let risco = req.body?.risco;
    const temp = Number(req.body?.temperatura);
    if (temp >= 39) risco = "vermelho";
    else if (temp >= 38) risco = "amarelo";
    else if (!risco) risco = "verde";
    const record = { id: Date.now(), nome: req.body?.nome, sintoma: req.body?.sintoma, temperatura: req.body?.temperatura, alergia: req.body?.alergia, observacao: req.body?.observacao, risco, status: "aguardando_medico", createdAt: new Date().toISOString() };
    db.triagens.push(record);
    writeDB(db);
    res.status(201).json(record);
  } catch (error) {
    console.error("Erro ao salvar triagem:", error);
    res.status(500).json({ erro: "Não foi possível salvar a triagem." });
  }
});

app.get("/triagens", (req, res) => {
  try { res.json(readDB().triagens); }
  catch (error) { res.status(500).json({ erro: "Não foi possível carregar as triagens." }); }
});
app.get("/lista-medicacoes", (req, res) => res.json(["Dipirona", "Paracetamol", "Ibuprofeno", "Amoxicilina", "Azitromicina", "Loratadina", "Omeprazol", "Buscopan", "Dramin", "Soro fisiológico"]));
app.post("/consulta", (req, res) => {
  try {
    const db = readDB();
    const consultation = { id: Date.now(), paciente: req.body?.paciente, diagnostico: req.body?.diagnostico, medicacao: req.body?.medicacao, obs: req.body?.obs, createdAt: new Date().toISOString() };
    db.consultas.push(consultation);
    writeDB(db);
    res.status(201).json(consultation);
  } catch (error) {
    console.error("Erro ao salvar consulta:", error);
    res.status(500).json({ erro: "Não foi possível salvar a consulta." });
  }
});
app.get("/medicacoes", (req, res) => {
  try { res.json(readDB().consultas); }
  catch (error) { res.status(500).json({ erro: "Não foi possível carregar as medicações." }); }
});
app.post("/logout", (req, res) => res.status(204).end());

const almoxarifadoRoutes = require("../backend/almoxarifado");
app.use((req, res, next) => { req.readDB = readDB; req.writeDB = writeDB; next(); });
app.use(almoxarifadoRoutes);

module.exports = app;

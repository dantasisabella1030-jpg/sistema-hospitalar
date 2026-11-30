
const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, "../frontend")));

const DB_FILE = path.join(__dirname, "db.json");

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    const inicial = { usuarios: [], pacientes: [], triagens: [], consultas: [], chamadasTV: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(inicial, null, 2));
    return inicial;
  }
  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  db.usuarios ||= [];
  db.pacientes ||= [];
  db.triagens ||= [];
  db.consultas ||= [];
  db.chamadasTV ||= [];
  return db;
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

app.post("/login", (req, res) => {
  const db = readDB();
  const user = db.usuarios.find(u => u.usuario === req.body.usuario && u.senha === req.body.senha);
  if (!user) return res.status(401).json({ erro: "Login inválido" });
  res.json({ id: user.id, usuario: user.usuario, tipo: user.tipo });
});

app.post("/usuarios", (req, res) => {
  try {
    const db = readDB();
    const { usuario, senha, tipo } = req.body;
    if (typeof usuario !== "string" || !usuario.trim() || typeof senha !== "string" || !senha.trim() || !["atendimento", "triagem", "medico"].includes(tipo)) {
      return res.status(400).json({ erro: "Preencha os campos corretamente e selecione um setor válido." });
    }
    const nomeUsuario = usuario.trim();
    if (db.usuarios.find(u => u.usuario.toLowerCase() === nomeUsuario.toLowerCase())) {
      return res.status(409).json({ erro: "Esse usuário já está cadastrado." });
    }
    const novoUsuario = { id: Date.now(), usuario: nomeUsuario, senha, tipo };
    db.usuarios.push(novoUsuario);
    writeDB(db);
    res.status(201).json({ mensagem: "Usuário cadastrado com sucesso!", usuario: { id: novoUsuario.id, usuario: novoUsuario.usuario, tipo: novoUsuario.tipo } });
  } catch (erro) {
    console.error("Erro ao cadastrar usuário:", erro);
    res.status(500).json({ erro: "Erro ao salvar o usuário." });
  }
});

app.get("/usuarios", (req, res) => {
  try {
    const db = readDB();
    res.json(db.usuarios.map(u => ({ id: u.id, usuario: u.usuario, tipo: u.tipo })));
  } catch (erro) {
    console.error("Erro ao listar usuários:", erro);
    res.status(500).json({ erro: "Erro ao carregar os usuários." });
  }
});

app.get("/pacientes", (req, res) => {
  try {
    const db = readDB();
    res.json(db.pacientes.filter(paciente => paciente.status === "triagem"));
  } catch (erro) {
    console.error("Erro ao listar pacientes:", erro);
    res.status(500).json({ erro: "Erro ao carregar os pacientes." });
  }
});

app.post("/atendimento", (req, res) => {
  const db = readDB();
  const paciente = { id: Date.now(), nome: req.body.nome, cpf: req.body.cpf, tipo: req.body.tipo, status: "triagem", createdAt: new Date() };
  db.pacientes.push(paciente);
  writeDB(db);
  res.json(paciente);
});

// Registra a chamada para a página da TV, que consulta esta rota periodicamente.
app.post("/tv/chamada", (req, res) => {
  try {
    const db = readDB();
    const paciente = db.pacientes.find(p => String(p.id) === String(req.body.pacienteId));
    if (!paciente) return res.status(404).json({ erro: "Paciente não encontrado na fila." });
    const chamadas = db.chamadasTV;
    const ultimaChamada = chamadas[0];
    const chamada = {
      id: Date.now(),
      paciente: paciente.nome || "Paciente sem nome",
      tipo: paciente.tipo || "",
      localTipo: "GUICHÊ",
      localNumero: ultimaChamada ? Number(ultimaChamada.localNumero) % 99 + 1 : 1,
      createdAt: new Date()
    };
    db.chamadasTV = [chamada, ...chamadas].slice(0, 10);
    writeDB(db);
    res.status(201).json({ chamada });
  } catch (erro) {
    console.error("Erro ao chamar paciente na TV:", erro);
    res.status(500).json({ erro: "Não foi possível registrar a chamada." });
  }
});

app.get("/tv/chamada", (req, res) => {
  try {
    const chamadas = readDB().chamadasTV;
    res.json({ chamada: chamadas[0] || null, historico: chamadas.slice(1, 5) });
  } catch (erro) {
    console.error("Erro ao carregar chamadas da TV:", erro);
    res.status(500).json({ erro: "Não foi possível carregar as chamadas." });
  }
});

app.post("/triagem", (req, res) => {
  const db = readDB();
  let risco = req.body.risco;
  if (req.body.temperatura >= 39) risco = "vermelho";
  else if (req.body.temperatura >= 38) risco = "amarelo";
  else if (!risco) risco = "verde";
  const triagem = { id: Date.now(), nome: req.body.nome, sintoma: req.body.sintoma, temperatura: req.body.temperatura, alergia: req.body.alergia, observacao: req.body.observacao, risco, status: "aguardando_medico", createdAt: new Date() };
  db.triagens.push(triagem);
  writeDB(db);
  res.json(triagem);
});

app.get("/triagens", (req, res) => res.json(readDB().triagens));
app.get("/lista-medicacoes", (req, res) => res.json(["Dipirona", "Paracetamol", "Ibuprofeno", "Amoxicilina", "Azitromicina", "Loratadina", "Omeprazol", "Buscopan", "Dramin", "Soro fisiológico"]));
app.post("/consulta", (req, res) => {
  const db = readDB();
  const consulta = { id: Date.now(), paciente: req.body.paciente, diagnostico: req.body.diagnostico, medicacao: req.body.medicacao, obs: req.body.obs, createdAt: new Date() };
  db.consultas.push(consulta);
  writeDB(db);
  res.json(consulta);
});
app.get("/medicacoes", (req, res) => res.json(readDB().consultas));

app.listen(PORT, () => console.log(`🏥 Hospital Pro escutando na porta ${PORT}`));

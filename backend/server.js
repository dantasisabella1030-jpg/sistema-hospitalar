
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

// BANCO DE DADOS
function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    const bancoInicial = {
      usuarios: [],
      pacientes: [],
      triagens: [],
      consultas: []
    };

    fs.writeFileSync(
      DB_FILE,
      JSON.stringify(bancoInicial, null, 2)
    );

    return bancoInicial;
  }

  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));

  db.usuarios ||= [];
  db.pacientes ||= [];
  db.triagens ||= [];
  db.consultas ||= [];

  return db;
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// LOGIN
app.post("/login", (req, res) => {
  const db = readDB();

  const user = db.usuarios.find(u =>
    u.usuario === req.body.usuario &&
    u.senha === req.body.senha
  );

  if (!user) {
    return res.status(401).json({
      erro: "Login inválido"
    });
  }

  res.json({
    id: user.id,
    usuario: user.usuario,
    tipo: user.tipo
  });
});

// CADASTRAR USUÁRIO
app.post("/usuarios", (req, res) => {
  try {
    const db = readDB();
    const { usuario, senha, tipo } = req.body;

    if (
      typeof usuario !== "string" ||
      !usuario.trim() ||
      typeof senha !== "string" ||
      !senha.trim() ||
      !["atendimento", "triagem", "medico"].includes(tipo)
    ) {
      return res.status(400).json({
        erro: "Preencha os campos corretamente e selecione um setor válido."
      });
    }

    const nomeUsuario = usuario.trim();

    const existente = db.usuarios.find(
      u => u.usuario.toLowerCase() === nomeUsuario.toLowerCase()
    );

    if (existente) {
      return res.status(409).json({
        erro: "Esse usuário já está cadastrado."
      });
    }

    const novoUsuario = {
      id: Date.now(),
      usuario: nomeUsuario,
      senha,
      tipo
    };

    db.usuarios.push(novoUsuario);
    writeDB(db);

    res.status(201).json({
      mensagem: "Usuário cadastrado com sucesso!",
      usuario: {
        id: novoUsuario.id,
        usuario: novoUsuario.usuario,
        tipo: novoUsuario.tipo
      }
    });
  } catch (erro) {
    console.error("Erro ao cadastrar usuário:", erro);

    res.status(500).json({
      erro: "Erro ao salvar o usuário."
    });
  }
});

// LISTAR USUÁRIOS
app.get("/usuarios", (req, res) => {
  try {
    const db = readDB();

    const usuarios = db.usuarios.map(u => ({
      id: u.id,
      usuario: u.usuario,
      tipo: u.tipo
    }));

    res.json(usuarios);
  } catch (erro) {
    console.error("Erro ao listar usuários:", erro);

    res.status(500).json({
      erro: "Erro ao carregar os usuários."
    });
  }
});

// ATENDIMENTO
app.post("/atendimento", (req, res) => {
  const db = readDB();

  const paciente = {
    id: Date.now(),
    nome: req.body.nome,
    cpf: req.body.cpf,
    tipo: req.body.tipo,
    status: "triagem",
    createdAt: new Date()
  };

  db.pacientes.push(paciente);
  writeDB(db);

  res.json(paciente);
});

// TRIAGEM
app.post("/triagem", (req, res) => {
  const db = readDB();

  let risco = req.body.risco;

  if (req.body.temperatura >= 39) {
    risco = "vermelho";
  } else if (req.body.temperatura >= 38) {
    risco = "amarelo";
  } else if (!risco) {
    risco = "verde";
  }

  const triagem = {
    id: Date.now(),
    nome: req.body.nome,
    sintoma: req.body.sintoma,
    temperatura: req.body.temperatura,
    alergia: req.body.alergia,
    observacao: req.body.observacao,
    risco,
    status: "aguardando_medico",
    createdAt: new Date()
  };

  db.triagens.push(triagem);
  writeDB(db);

  res.json(triagem);
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  const db = readDB();
  res.json(db.triagens);
});

// LISTA DE MEDICAÇÕES
app.get("/lista-medicacoes", (req, res) => {
  res.json([
    "Dipirona",
    "Paracetamol",
    "Ibuprofeno",
    "Amoxicilina",
    "Azitromicina",
    "Loratadina",
    "Omeprazol",
    "Buscopan",
    "Dramin",
    "Soro fisiológico"
  ]);
});

// CONSULTA
app.post("/consulta", (req, res) => {
  const db = readDB();

  const consulta = {
    id: Date.now(),
    paciente: req.body.paciente,
    diagnostico: req.body.diagnostico,
    medicacao: req.body.medicacao,
    obs: req.body.obs,
    createdAt: new Date()
  };

  db.consultas.push(consulta);
  writeDB(db);

  res.json(consulta);
});

// MEDICAÇÕES / CONSULTAS REGISTRADAS
app.get("/medicacoes", (req, res) => {
  const db = readDB();
  res.json(db.consultas);
});

// INICIAR SERVIDOR
app.listen(PORT, () => {
  console.log(`🏥 Hospital Pro rodando em http://localhost:${PORT}`);
});

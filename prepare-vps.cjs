const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const green = (text) => `\x1b[32m${text}\x1b[0m`;
const blue = (text) => `\x1b[34m${text}\x1b[0m`;
const red = (text) => `\x1b[31m${text}\x1b[0m`;

const srcDir = process.cwd();
const destDir = path.join(srcDir, 'upload-para-vps');

console.log(blue('======================================================================'));
console.log(blue('   PREPARADOR DE PACOTE DE PRODUÇÃO PARA VPS - GESTOR DE CONTRATOS'));
console.log(blue('======================================================================\n'));

// Função auxiliar para copiar pastas recursivamente
function copyFolderSync(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from).forEach(element => {
    if (element === 'node_modules' || element === '.git') return;
    const stat = fs.lstatSync(path.join(from, element));
    if (stat.isFile()) {
      fs.copyFileSync(path.join(from, element), path.join(to, element));
    } else if (stat.isDirectory()) {
      copyFolderSync(path.join(from, element), path.join(to, element));
    }
  });
}

function cleanDirectory(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function prepare() {
  try {
    // 1. Garantir que a build local está atualizada
    console.log(blue('[*] 1/5 - Gerando build otimizada do projeto...'));
    execSync('npm run build', { stdio: 'inherit' });
    console.log(green('[OK] Build concluída com sucesso.\n'));

    // 2. Limpar/criar pasta de destino
    console.log(blue('[*] 2/5 - Criando pasta isolada "upload-para-vps"...'));
    cleanDirectory(destDir);
    fs.mkdirSync(destDir, { recursive: true });

    // 3. Copiar a pasta dist/ e a pasta data/
    console.log(blue('[*] 3/5 - Copiando arquivos compilados (dist/) e banco local (data/)...'));
    copyFolderSync(path.join(srcDir, 'dist'), path.join(destDir, 'dist'));
    copyFolderSync(path.join(srcDir, 'data'), path.join(destDir, 'data'));
    fs.copyFileSync(path.join(srcDir, '.env.example'), path.join(destDir, '.env.example'));
    console.log(green('[OK] Arquivos copiados.\n'));

    // 4. Criar package.json de produção otimizado (sem devDependencies e leve)
    console.log(blue('[*] 4/5 - Criando package.json de produção...'));
    const prodPackage = {
      name: "gestor-contratos-vps",
      version: "1.0.0",
      private: true,
      type: "module",
      scripts: {
        "start": "node dist/server.cjs"
      },
      dependencies: {
        "express": "^4.21.2",
        "dotenv": "^17.2.3"
      }
    };
    fs.writeFileSync(
      path.join(destDir, 'package.json'),
      JSON.stringify(prodPackage, null, 2),
      'utf8'
    );
    console.log(green('[OK] package.json de produção gerado.\n'));

    // 5. Criar instalador install.sh específico para a pasta de produção
    console.log(blue('[*] 5/5 - Gerando script instalador install.sh otimizado...'));
    
    const installScript = `#!/bin/bash

# ==============================================================================
#  Instalador Otimizado de Produção - Gestor de Contratos
#  Suporte: Debian / Ubuntu (Executar dentro da pasta de produção na VPS)
# ==============================================================================

VERDE='\\033[0;32m'
AZUL='\\033[0;34m'
AMARELO='\\033[1;33m'
VERMELHO='\\033[0;31m'
NC='\\033[0m'

echo -e "\${AZUL}======================================================================"
echo "    INSTALADOR DE PRODUÇÃO - GESTOR DE CONTRATOS (DEBIAN/UBUNTU)"
echo -e "======================================================================\${NC}"

if [ "\$EUID" -ne 0 ]; then
  echo -e "\${VERMELHO}[ERRO] Este instalador deve ser executado como ROOT (ou com sudo).\${NC}"
  echo "Por favor, execute: sudo bash install.sh"
  exit 1
fi

APP_DIR="\$(cd "\$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
echo -e "\${AZUL}[Info] Pasta do aplicativo: \${APP_DIR}\${NC}"

# Confirmar OS
if [ ! -f /etc/debian_version ]; then
  echo -e "\${AMARELO}[AVISO] Este script foi projetado para Debian/Ubuntu.\${NC}"
  read -p "Deseja continuar? (s/N): " CONTINUAR
  if [[ ! "\$CONTINUAR" =~ ^[sS]$ ]]; then
    exit 1
  fi
fi

# Configurações do usuário
read -p "Digite a porta em que o aplicativo vai rodar internamente [default: 3000]: " APP_PORT
APP_PORT=\${APP_PORT:-3000}

read -p "Digite o domínio ou IP público da VPS [default: _]: " DOMAIN_OR_IP
DOMAIN_OR_IP=\${DOMAIN_OR_IP:-_}

# 1. Atualizar e Instalar dependências básicas do sistema
echo -e "\${AZUL}[1/6] Atualizando pacotes do sistema...\${NC}"
apt-get update -y
apt-get install -y curl build-essential

# 2. Instalar Node.js v20 LTS se necessário
echo -e "\${AZUL}[2/6] Verificando Node.js...\${NC}"
if ! command -v node &> /dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
else
  echo -e "\${VERDE}[OK] Node.js já instalado: \$(node -v)\${NC}"
fi

# 3. Instalar Nginx se necessário
echo -e "\${AZUL}[3/6] Verificando Nginx...\${NC}"
if ! command -v nginx &> /dev/null; then
  apt-get install -y nginx
  systemctl start nginx
  systemctl enable nginx
fi

# 4. Configurar aplicação (.env e dependências leves de produção)
echo -e "\${AZUL}[4/6] Instalando dependências de produção do Node...\${NC}"
cd "\$APP_DIR"

if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s/PORT=.*/PORT=\$APP_PORT/g" .env 2>/dev/null || echo "PORT=\$APP_PORT" >> .env
fi

# Instala apenas dependências de produção (express e dotenv), sem devDependencies pesadas!
npm install --omit=dev
echo -e "\${VERDE}[OK] Dependências instaladas.\${NC}"

# 5. Criar usuário seguro e acertar permissões do banco JSON local
echo -e "\${AZUL}[5/6] Configurando permissões de escrita do banco local...\${NC}"
if ! id -u gestor-contratos &>/dev/null; then
  useradd -r -m -s /sbin/nologin gestor-contratos
fi

mkdir -p "\$APP_DIR/data"
chown -R gestor-contratos:www-data "\$APP_DIR"
chmod -R 775 "\$APP_DIR/data"

# 6. Criar serviço Systemd
echo -e "\${AZUL}[6/6] Configurando o daemon no Systemd...\${NC}"
SERVICE_FILE="/etc/systemd/system/gestor-contratos.service"

cat <<EOF > "\$SERVICE_FILE"
[Unit]
Description=Gestor de Contratos App
After=network.target

[Service]
Type=simple
User=gestor-contratos
WorkingDirectory=\$APP_DIR
ExecStart=/usr/bin/node dist/server.cjs
Restart=always
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=gestor-contratos
Environment=NODE_ENV=production
Environment=PORT=\$APP_PORT

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl stop gestor-contratos 2>/dev/null
systemctl start gestor-contratos
systemctl enable gestor-contratos

if systemctl is-active --quiet gestor-contratos; then
  echo -e "\${VERDE}[OK] Serviço gestor-contratos ativo.\${NC}"
else
  echo -e "\${VERMELHO}[ERRO] Falha ao iniciar o serviço. Cheque os logs: journalctl -u gestor-contratos\${NC}"
fi

# 7. Configurar Nginx
echo -e "\${AZUL}[BÔNUS] Configurando Nginx Proxy Reverso...\${NC}"
NGINX_CONF="/etc/nginx/sites-available/gestor-contratos"

cat <<EOF > "$NGINX_CONF"
server {
    listen 80;
    server_name \$DOMAIN_OR_IP;

    client_max_body_size 15M;

    location / {
        proxy_pass http://localhost:\$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \\\$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \\\$host;
        proxy_cache_bypass \\\$http_upgrade;
        proxy_set_header X-Real-IP \\\$remote_addr;
        proxy_set_header X-Forwarded-For \\\$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \\\$scheme;
    }
}
EOF

ln -sf "\$NGINX_CONF" /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default 2>/dev/null

if nginx -t; then
  systemctl restart nginx
  echo -e "\${VERDE}[OK] Nginx reconfigurado e reiniciado com sucesso!\${NC}"
else
  echo -e "\${VERMELHO}[ERRO] Configuração do Nginx inválida!\${NC}"
fi

echo -e "\${VERDE}======================================================================"
echo "    INSTALAÇÃO DE PRODUÇÃO CONCLUÍDA COM SUCESSO!"
echo -e "======================================================================\${NC}"
echo "Acesse: http://\${DOMAIN_OR_IP}"
`;

    fs.writeFileSync(path.join(destDir, 'install.sh'), installScript, 'utf8');
    
    // Converter quebras de linha para padrão Unix (LF) no instalador
    const finalScriptContent = fs.readFileSync(path.join(destDir, 'install.sh'), 'utf8');
    fs.writeFileSync(path.join(destDir, 'install.sh'), finalScriptContent.replace(/\r\n/g, '\n'), 'utf8');
    
    console.log(green('[OK] install.sh de produção gerado.\n'));

    // 6. Criar um manual simplificado DEPLOY.md para a pasta de produção
    const deployManual = `# Como instalar esta pasta na sua VPS Debian

Você está visualizando a pasta de produção isolada do **Gestor de Contratos**. Ela contém apenas o backend compilado, o frontend otimizado e os arquivos de banco local JSON.

## Passos para Instalação:

1. **Suba apenas esta pasta (\`upload-para-vps\`)** para a sua VPS Debian, no diretório \`/var/www/gestor-contratos\`.
2. Acesse a VPS via SSH.
3. Entre na pasta e execute o instalador como root:
   \`\`\`bash
   cd /var/www/gestor-contratos
   sudo chmod +x install.sh
   sudo ./install.sh
   \`\`\`
4. Digite a porta (ex: \`3000\`) e o domínio ou IP público da VPS quando solicitado.

Pronto! O instalador cuidará de baixar o Node.js v20, Nginx, instalar as dependências de produção leves e criar o daemon em segundo plano automaticamente.
`;
    fs.writeFileSync(path.join(destDir, 'DEPLOY.md'), deployManual, 'utf8');

    console.log(green('======================================================================'));
    console.log(green('   PACOTE PRONTO COM SUCESSO!'));
    console.log(green(`   Suba APENAS a pasta: ${destDir}`));
    console.log(green('======================================================================'));

  } catch (err) {
    console.log(red(`\n[ERRO] Ocorreu uma falha na preparação: ${err.message}`));
  }
}

prepare();

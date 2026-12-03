# Inter Insights

Aplicação web de pesquisas e inteligência de dados da Internacional de Limeira. O código fica em `src/` e os recursos visuais usados pela aplicação ficam em `prototype/assets/`.

## Ambiente de teste

No Windows, instale Git, Node.js 24 (24.15 ou mais recente da série 24, com npm) e JDK 21. Confira as instalações com `git --version`, `node -v`, `npm -v` e `java -version` em um novo CMD. O primeiro início usa a internet para baixar os emuladores. Para usar uma distribuição portátil de Java, defina `INTER_JAVA_HOME` com a pasta da instalação.

```bat
git clone https://github.com/Liposor/inter-insights.git
cd inter-insights
npm ci
npm run local
```

Nas próximas vezes, entre na pasta e execute `npm run local`. Para atualizar, use `git pull --ff-only` e repita `npm ci` antes de iniciar. Cada computador mantém seu próprio banco local. Um clone novo começa com a conta de teste e sem as pesquisas de outro dispositivo.

Abra [Inter Insights local](http://127.0.0.1:5173/) no computador que está executando os serviços. O inicializador prepara somente os emuladores e o projeto de teste `demo-inter-insights`.

| Acesso de teste | Valor |
| --- | --- |
| E-mail | `admin@inter.exemplo` |
| Senha | `InterLocal2026!` |
| Firebase Emulator UI | [http://127.0.0.1:4000](http://127.0.0.1:4000/) |

Os links criados nesse ambiente também usam `127.0.0.1`. Abra-os em outra janela ou perfil do **mesmo computador**. Cada perfil pode simular um participante. Encerre com Ctrl+C e aguarde a exportação automática para guardar o estado entre reinícios. Use a conta de teste exclusivamente no emulador.

Também é possível rodar cada serviço separadamente em terminais distintos com `npm run emulators`, `npm run seed` e `npm run dev`.

## Fluxo de teste

1. Entre com a conta local e abra **Pesquisas → Nova pesquisa**. Clique em **Página inicial** para escolher a imagem de capa, editar o título, a descrição e a mensagem final. No ambiente local, também é possível enviar uma imagem do computador.
2. Use **Usar modelo do Limeirão** ou adicione formatos do catálogo pesquisável. Organize as perguntas em seções, configure limites, alternativas e condições no painel **Propriedades** e use **Prévia** para experimentar a pesquisa. **Ver abertura** reproduz a animação na própria tela de edição.
3. Defina canal e validade, publique e gere o QR Code. O rascunho publicado vira uma versão imutável. Para comparar canais no mesmo relatório, crie outro link e selecione essa versão. Você pode pausar a pesquisa inteira ou revogar links individuais.
4. Abra o link como participante. Depois da abertura, confira a capa e clique em **Iniciar pesquisa**. A abertura acompanha o envio. A confirmação aparece após a gravação no Firestore. Uma identidade anônima pode enviar uma resposta por pesquisa.
5. Em **Resultados**, escolha a versão, filtre por canal ou data e use **Cruzamento de respostas**. Exporte CSV, JSON, Excel ou PowerPoint.
6. Em **Resultados**, clique em **Criar apresentação** ou acesse **Apresentações**. Vincule uma versão e, se quiser, um canal. **Gerar slides da pesquisa** cria uma sequência editável. Selecione elementos no slide ou pelo painel, ajuste o conteúdo e a posição, salve e baixe o PowerPoint.
7. Com cinco respostas válidas no recorte, gere um link agregado. Abra-o como visitante e revogue-o em **Compartilhamentos**.

Para testar permissões, crie uma segunda conta em **Authentication** no Emulator UI, copie o UID e associe um perfil em **Permissões**. Os perfis Administrador, Editor, Analista e Leitor têm regras distintas no Firestore.

## Validação

```powershell
npm test
npm run build
npm run test:rules
npm run test:e2e
```

Os dois últimos comandos usam os serviços locais. O teste de navegador usa o Chrome instalado no Windows ou o executável indicado em `CHROME_PATH`. Ele cria registros identificados como homologação e salva as capturas em `docs/revisao/`.

## Imagens e rascunhos

O editor guarda alterações de pesquisa automaticamente neste navegador. **Salvar rascunho** grava a versão de edição no Firestore. **Salvar e ir para publicação** abre a etapa em que a equipe gera o link e o QR.

A capa pode usar a biblioteca do clube ou um endereço HTTPS autorizado em `VITE_IMAGE_HOSTS`. Essa variável aceita nomes de host separados por vírgulas. No ambiente local, o envio reduz JPG, PNG ou WebP e grava o derivado em `public/media/`. Os arquivos dessa pasta entram no build. Guarde-a junto com os dados de teste se copiar o workspace. As apresentações guardam imagens importadas no IndexedDB do navegador de origem e as incluem no arquivo exportado.

## Adoção institucional

A configuração real usa as chaves públicas do Firebase Web em `.env.local`, conforme [o exemplo](.env.example). O provisionamento inicial do administrador, a implantação das regras e índices e o Hosting são operações da organização. [Arquitetura, segurança e limites](docs/operacao.md)

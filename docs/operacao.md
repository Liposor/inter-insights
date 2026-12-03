# Operação, arquitetura e limites

## Modelo

| Caminho | Conteúdo e acesso |
| --- | --- |
| `orgs/{org}/members/{uid}` | Associação e perfil, concedidos e revogados por administrador. |
| `orgs/{org}/surveys/{id}` | Rascunho, apresentação e estado operacional. Edição exige perfil autorizado. |
| `orgs/{org}/surveys/{id}/versions/{version}` | Conteúdo imutável no momento da publicação. |
| `publicLinks/{token}` | Projeção pública da versão, canal e vigência. O público lê um token conhecido e vigente. O estado da pesquisa também é verificado. |
| `orgs/{org}/surveys/{id}/responses/{uid}` | Resposta individual, versão, canal, horário de gravação e duração. A coleta é autenticada anonimamente. |
| `orgs/{org}/surveys/{id}/receipts/{uid}` | Recibo da conta anônima. A gravação conjunta com a resposta impede repetição pela mesma identidade. |
| `reportLinks/{token}` | Contagem, média de duração e NPS agregado. Links expiram e admitem revogação. |
| `orgs/{org}/decks/{id}` | Apresentação vinculada a uma versão da pesquisa, com tema, slides, elementos e fontes de dados. Acesso reservado à equipe. |

React, TypeScript e Vite entregam uma aplicação estática. Acesso ao Firebase passa pelo repositório modular. Analytics é calculado no cliente sobre os registros carregados e validados. Bibliotecas de QR, Excel e PowerPoint são carregadas sob demanda. [SDK Firebase](https://firebase.google.com/docs/web/setup) · [Transações e lotes](https://firebase.google.com/docs/firestore/manage-data/transactions)

## Conta institucional

1. Crie um projeto Firebase da organização e confirme o plano Spark. Configure Firestore Standard e ative e-mail/senha e autenticação anônima.
2. Registre o app web, complete `.env.local` e configure `VITE_USE_EMULATORS=false` com os identificadores do projeto real.
3. Crie a primeira conta em Authentication. Com acesso de console próprio, crie `orgs/{VITE_ORG_ID}/members/{uid}` com `name`, `role: admin` e `updatedAt` do tipo timestamp. As demais associações podem ser gerenciadas pela aplicação.
4. Faça o build institucional e aplique as regras e índices ao projeto da organização. A configuração de Hosting está em `firebase.json`. Revise o projeto selecionado antes de implantar.
5. Defina responsáveis por acesso, privacidade, retenção e atendimento às solicitações dos titulares antes de coletar dados reais.

[Planos Firebase](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) · [Autenticação por senha](https://firebase.google.com/docs/auth/web/password-auth) · [Autenticação anônima](https://firebase.google.com/docs/auth/web/anonymous-auth)

## Custos e manutenção

Como estimativa conservadora, a abertura pública envolve a leitura do link e a verificação do estado da pesquisa. O envio inclui a leitura do recibo e duas gravações em lote. Dependências consultadas pelas regras também podem gerar leituras cobradas. Como planejamento inicial, use até oito leituras e duas gravações por participação completa, fora consultas administrativas e repetições. Cada versão de resultados carrega páginas de até 100 respostas. A visão geral consulta contagens de até 12 pesquisas recentes. As cotas efetivas e o consumo devem ser acompanhados no projeto institucional. [Limites Cloud Firestore](https://firebase.google.com/docs/firestore/quotas) · [Cobrança e leituras de regras](https://firebase.google.com/docs/firestore/pricing)

Exporte recortes pela interface e administre retenção no console. Bloqueio, revogação e expiração valem para acessos posteriores. Cópias exportadas ou informações já vistas podem ser retidas pelo destinatário. A configuração utiliza autenticação, Firestore e Hosting tradicional. Abertura em MP4 e escudo são arquivos estáticos.

## Limites desta versão

- O catálogo oferece 56 tipos de pergunta. A pesquisa aceita até 30 perguntas, 12 seções e condições baseadas em alternativas anteriores. Os formatos do catálogo original que dependem de arquivos persistentes, captura ou interação especializada seguem pendentes.
- O perfil Leitor tem acesso às leituras internas, inclusive respostas necessárias ao cálculo cliente. Administradores e analistas podem publicar relatórios agregados. Regras e UI usam quatro perfis.
- Excel inclui indicadores e respostas. Além da exportação rápida de resultados, o Report Studio permite criar até 30 slides por apresentação, com elementos editáveis e dados da versão e do canal selecionados. Gráficos usam até as mil respostas mais recentes da versão. A exportação gera gráficos e tabelas nativos. A conversão para PDF e painéis analíticos avançados permanecem pendentes.
- Aplicações hospedadas usam capas estáticas incluídas no build ou URLs HTTPS das origens configuradas na aplicação. Em desenvolvimento, o editor autenticado no emulador também pode enviar capas a `public/media/`. Imagens locais do Report Studio ficam no IndexedDB do navegador de origem. O Firestore armazena referências. [Requisitos de Cloud Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)
- Os filtros e as exportações operam sobre as páginas carregadas. Leitura de listagens é limitada. Assimetria de amostra e dados incompletos devem ser considerados ao interpretar métricas.
- A lógica das perguntas dinâmicas é validada no navegador e ao recalcular as respostas. As regras verificam identidade, vínculos, IDs, limite do JSON serializado e vigência no servidor. A sintaxe e o conteúdo do JSON são verificados ao ler os resultados.
- Uma instalação do navegador pode adquirir outra identidade após limpar os dados. O recibo evita duplicação para a mesma identidade, sem identificação da pessoa física.
- O relatório público exige cinco respostas válidas no recorte. É uma medida básica de agregação. A organização precisa avaliar o contexto e reidentificação antes de compartilhar resultados reais.
- Os emuladores guardam o estado entre reinícios após a exportação. Se o Windows impedir a troca de diretórios, o inicializador procura a exportação completa mais recente, inclusive em pastas temporárias do Firebase CLI. Ambiente emulado e links de loopback destinam-se ao computador local.

## Referências visuais

Escudo, imagens editoriais, cinema e fontes ficam em `prototype/assets/`. A abertura usa um MP4 de cada orientação, com composição CSS de contingência quando o vídeo falha e uma tela estática para movimento reduzido. No envio público, o carregamento pode terminar depois da animação e a confirmação depende do Firestore. [Licença da fonte Inter](../prototype/assets/LICENSE-inter.txt) · [Licença da fonte Barlow Condensed](../prototype/assets/LICENSE-barlow.txt)

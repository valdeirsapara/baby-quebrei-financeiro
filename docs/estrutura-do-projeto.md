# Estrutura do projeto e convenções

## 1. Organização geral

O projeto usa o padrão `src/`: o código da aplicação fica separado dos arquivos de configuração e documentação da raiz.

```text
baby-quebrei-gestao-financeira/
├── docs/                       # documentação do projeto
├── src/                        # código executável da aplicação
│   ├── config/                 # configurações globais do Django
│   │   ├── settings.py
│   │   ├── urls.py
│   │   ├── asgi.py
│   │   └── wsgi.py
│   ├── templates/              # templates centralizados
│   │   ├── apps/               # templates específicos de cada app
│   │   └── default.html         # layouts e templates globais
│   └── static/                 # CSS, JavaScript, imagens e fontes
├── manage.py                   # entrada dos comandos Django
├── pyproject.toml              # projeto Python e dependências
└── README.md
```

O `manage.py` permanece na raiz por conveniência, mas adiciona `src/` ao caminho de importação. Assim, comandos como `python manage.py runserver` continuam funcionando.

## 2. Apps Django

Cada domínio do sistema deve ser implementado como um app Django. Os apps Python ficam dentro de `src/` e usam nomes curtos, em inglês e no formato `snake_case`.

Exemplo:

```text
src/
├── accounts/
│   ├── migrations/
│   ├── admin.py
│   ├── apps.py
│   ├── models.py
│   ├── urls.py
│   └── views.py
└── config/
```

Ao criar um app a partir da raiz, informe o destino dentro de `src/`:

```powershell
New-Item -ItemType Directory src/accounts
python manage.py startapp accounts src/accounts
```

Depois, registre o app em `INSTALLED_APPS` e conecte suas URLs no arquivo global `config/urls.py`.

## 3. Regra oficial para templates

Os templates são centralizados em `src/templates/`. Não usaremos uma pasta `templates` dentro de cada app.

Existem duas categorias:

1. **Templates específicos de apps:** ficam em `templates/apps/<nome_do_app>/`.
2. **Templates globais:** ficam diretamente em `templates/`.

Para um app chamado `accounts`, a organização deve ser:

```text
src/templates/
├── apps/
│   └── accounts/
│       ├── index.html
│       ├── detail.html
│       ├── form.html
│       ├── _table_of_accounts.html
│       └── _account_row.html
├── default.html
├── 403.html
├── 404.html
└── 500.html
```

### Templates de página

Arquivos que representam uma página completa usam nomes descritivos, sem prefixo:

```text
apps/accounts/index.html
apps/accounts/detail.html
apps/accounts/form.html
```

Uma view deve referenciá-los pelo caminho completo:

```python
return render(request, "apps/accounts/index.html", context)
```

### Templates parciais

Trechos reutilizáveis que não representam uma página completa começam com `_`:

```text
apps/accounts/_table_of_accounts.html
apps/accounts/_account_row.html
```

Eles devem ser incluídos usando o caminho completo:

```django
{% include "apps/accounts/_table_of_accounts.html" %}
```

Use nomes de arquivo em `snake_case`. O prefixo `_` deixa explícito que o arquivo é um fragmento e não deve ser renderizado sozinho.

### Templates globais

Layouts-base, páginas de erro e fragmentos realmente compartilhados por todo o sistema ficam diretamente em `src/templates/`:

```text
templates/default.html
templates/404.html
templates/_messages.html
```

As páginas dos apps devem estender o layout global:

```django
{% extends "default.html" %}

{% block content %}
    <!-- conteúdo do app -->
{% endblock %}
```

Não coloque diretamente em `templates/` um arquivo que pertença somente a um app. Nesse caso, ele deve ficar em `templates/apps/<nome_do_app>/`.

## 4. Arquivos estáticos

Os arquivos estáticos são centralizados em `src/static/`. Devem ser separados por tipo e, quando forem específicos, pelo nome do app.

```text
src/static/
├── css/
│   ├── app.css
│   └── apps/
│       └── accounts.css
├── js/
│   ├── app.js
│   └── apps/
│       └── accounts/
│           └── IndexController.js
└── images/
```

Todo template que referencia arquivos estáticos deve carregar a tag `static`:

```django
{% load static %}
<link rel="stylesheet" href="{% static 'css/app.css' %}">
<script src="{% static 'js/apps/accounts/IndexController.js' %}"></script>
```

Arquivos globais, como `app.js` e `app.css`, ficam na raiz de seu tipo. Arquivos usados por somente um app ficam no namespace desse app.

## 5. Configuração de caminhos

Em `config/settings.py`, `BASE_DIR` representa a raiz do repositório e `SRC_DIR` representa a pasta de código:

```python
BASE_DIR = Path(__file__).resolve().parents[2]
SRC_DIR = BASE_DIR / "src"
```

Os diretórios compartilhados são configurados assim:

```python
TEMPLATES[0]["DIRS"] = [SRC_DIR / "templates"]
STATIC_URL = "/static/"
STATICFILES_DIRS = [SRC_DIR / "static"]
```

Ao adicionar novos templates ou arquivos estáticos, preserve esses diretórios em vez de criar caminhos paralelos na raiz do projeto.

## 6. Resumo das regras

- Código Django fica em `src/`.
- Configurações globais ficam em `src/config/`.
- Apps Django ficam em `src/<nome_do_app>/`.
- Todos os templates ficam centralizados em `src/templates/`.
- Templates de apps ficam em `src/templates/apps/<nome_do_app>/`.
- Layouts e templates globais ficam diretamente em `src/templates/`.
- Partials começam com `_` e usam nomes em `snake_case`.
- Arquivos estáticos ficam em `src/static/` e os específicos de um app usam o namespace do app.
- Views e tags `{% include %}` sempre usam o caminho completo do template a partir de `src/templates/`.

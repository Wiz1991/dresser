<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img alt="" src="docs/images/logo-light.svg" width="96" height="96">
</picture>

# Komoda

A wardrobe and laundry app.

[![CI](https://github.com/Wiz1991/dresser/actions/workflows/ci.yml/badge.svg)](https://github.com/Wiz1991/dresser/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Wiz1991/dresser?color=111)](https://github.com/Wiz1991/dresser/releases)
[![Licence: PolyForm Noncommercial](https://img.shields.io/badge/licence-PolyForm_Noncommercial-111)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.webp">
  <img alt="Komoda on a laptop, a tablet and a phone" src="docs/images/hero-light.webp">
</picture>

</div>

## Features

- Outfits from your clean clothes, by style and weather
- Laundry sorted into loads by care label, with the settings for your washing machine
- Weekly plan, trips and packing lists
- Add clothes from a photo, care label, barcode, shop link, receipt or order email
- Wishlist with price alerts
- An assistant you can type or talk to
- Virtual try-on (needs an AI key)
- A separate wardrobe for each person
- Installs on phones and computers, works offline, and has a view for a wall tablet
- Export and restore everything as one zip

## Try it here

You need [Node](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/Wiz1991/dresser.git
cd dresser
npm install
npm run dev
```

Open the link it prints. It signs you in, needs no account and no key, and stand-ins answer for every outside service. **You**, **Data** has a sample wardrobe to look around with.

## How it runs

Komoda runs on Cloudflare: Workers, one Durable Object with SQLite, R2 for the pictures, and a small container for the voice. A merge into `main` goes online by itself. The [deployment guide](docs/DEPLOY.md) has the settings, the keys and how to run your own.

The daily part of Komoda works without AI. The assistant, planning trips with it, product pictures, try-on, and reading photos of care labels and receipts need a [key](docs/DEPLOY.md#ai-services).

## Documentation

- [User guide](docs/GUIDE.md)
- [Deployment](docs/DEPLOY.md): new versions, Google, AI, limits, backups
- [Outgoing connections](docs/DEPLOY.md#which-addresses-it-calls): every address Komoda calls
- [Architecture](docs/ARCHITECTURE.md)
- [Changelog](CHANGELOG.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how it is built and tested. Report bugs in [Issues](https://github.com/Wiz1991/dresser/issues), ask in [Discussions](https://github.com/Wiz1991/dresser/discussions), and report security problems [privately](SECURITY.md).

Built with TypeScript, Cloudflare Workers, Fastify, SQLite, React and Tailwind.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE): free to use, change and share, but not commercially. Parts made by others keep their own licences, such as [shadcn/ui](apps/web/src/components/ui/LICENSE.md) (MIT).

Komoda was called Dresser until version 0.2.1. Some settings keep that name.

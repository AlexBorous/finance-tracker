# Product

<!-- impeccable:product-schema 1 -->

## Platform
web and Android

## Users
A Greek freelancer managing a private finance workspace. The user confirmed tax and accountant preparation as the primary priority.

## Product Purpose
Bring bank transactions, invoices, personal receipt planning, VAT records and accountant questions into one local workspace. Make the next preparation task easy to identify and complete.

## Operating Context
Production runs entirely on Cloudflare behind owner-only Access authentication, with durable SQLite storage and scheduled syncs. A separate local development copy remains on the user's Mac. Eurobank and Revolut records, Greek bookkeeping vocabulary, timologio invoice preparation, myDATA records and accountant questions are existing workflows.

## Capabilities and Constraints
Next.js and React with SQLite, plus an Android Compose companion with a Kotlin Multiplatform data/domain module. Preserve existing calculation semantics, data sources, financial caveats, routes and form actions. Planning inputs and recorded VAT differences must retain their existing qualifications. No fabricated financial records or unsupported tax claims.

## Brand Commitments
The user wants a distinctive, deliberate interface that avoids a generic AI-generated appearance.

## Evidence on Hand
README.md and existing application routes describe current functionality. Private data belongs in the protected workspace; cloud integration credentials belong in Cloudflare secrets. Local data and credentials remain excluded from source control.

## Product Principles
- Prioritize tax and accountant preparation.
- Keep financial evidence and caveats near the relevant figures.
- Make outstanding work and next actions easy to find.
- Keep frequent data interactions immediate and accessible.

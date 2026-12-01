# AADE account connection investigation

Checked 11 November 2026. No full-account connection has been configured.

## Findings

1. **Official myDATA: verified partial access.** Existing integration calls `RequestDocs` and `RequestTransmittedDocs`. The current ERP specification also documents `RequestVatInfo` and `RequestE3Info`. These return book/reporting data; they do not establish filed assessments, actual unpaid tax or how payments were allocated. A read-only `GET RequestVatInfo` request for January 2026 with the existing credentials returned HTTP 200 and `RequestedVatInfo` XML. No response data or credentials were persisted by the probe, and no declaration was submitted. This verifies this endpoint only, not an ongoing sync implementation.
   - [Current ERP specification, §§4.2.10–11 and 6.4](https://www.aade.gr/sites/default/files/2026-09/myDATA%20API%20Documentation%20v2.0.2_official_erp_1.pdf)
2. **Official full-account API: not found in the published catalogues reviewed.** This is a research result, not proof that no restricted service exists. AADE documents a formal process for supplying tax information, including through web services, subject to legal justification, tax confidentiality and its approval process. Eligibility for this personal tracker is unconfirmed. The published contact is `diled.dept.13@aade.gr`.
   - [AADE data provision procedure](https://www.aade.gr/horigisi-forologikon-stoiheion-se-foreis-kai-prosopa-ektos-tis-forologikis-dioikisis)
   - [Business web-service catalogue](https://www.aade.gr/katalogos-ilektronikon-ypiresion-aade-pros-tis-epiheiriseis)
   - [Public administration services](https://www.aade.gr/katalogos-ilektronikon-ypiresion-aade-pros-ti-dimosia-dioikisi)
3. **Forin Workspaces: potential intermediary, not a verified connector.** Its own documentation describes retrieval of payment identities/tax obligations and requires the client's Taxis credentials. Its changelog announces per-user API keys (version 3.5.67). No reviewed API contract confirms that the retrieved obligations, payments, filed VAT returns or salary certificates can be read through that API. Do not confuse its client billing ledger with the taxpayer's AADE ledger. Documentation requests returned 403 on some follow-up fetches; endpoint coverage remains unverified.
   - [Automatic retrieval documentation](https://www.forin.gr/help/item/598/automath-antlhsh-dedomenwn)
   - [API key announcement](https://www.forin.gr/workspaces/changelog)
   - [Client billing ledger distinction](https://www.forin.gr/help/category/56/forin-workspaces?page=9)
4. **Epsilon TaxSystem: another lead, not a verified connector.** It documents an API Connectivity module with separate API users. The reviewed material does not establish tax-account endpoint coverage, permissions or the upstream access mechanism. Its current debt-management help page says “Coming Soon”; it cannot serve as an integration contract.
   - [API users](https://kb.epsilonnet.gr/taxsystem/syndesi-christon-me-christes-api/)
   - [Debt-management help](https://kb.epsilonnet.gr/taxsystem/diacheirisi-ofeilon/)
5. **MyAFS: product lead only.** Its terms describe AADE/EFKA access and storage/use of Taxis credentials. No public developer contract for our required data was verified. Do not buy or share credentials based on a product claim alone.
   - [Provider terms and privacy](https://www.myafsapp.gr/accounts/register/)

## Recommended next step

Confirm the accountant's existing platform and request its supported read-only API or structured export. In parallel, ask AADE whether this taxpayer can obtain an authorised web service for their own tax account. Neither consent alone nor a myDATA subscription key establishes access to a different tax service. A Taxis OAuth login also does not establish permission to read account data.

Require an actual documented contract and sample before writing a provider adapter. Confirm upstream authorisation, credential handling, scope/revocation and whether credentials are held by the accountant or provider. A product that asks for Taxis credentials has not thereby demonstrated a delegated, limited-permission API.

Until a supported connection is confirmed, official exported records remain the reconciliation source. Do not add an unofficial background scraper or a misleading “full AADE connected” status.

## Data required from the eventual connection

- Debt identifier, tax type, tax year/reporting period, assessment and instalment dates, original amount and outstanding amount, including regulated debts where relevant.
- Payment/credit identifier, value date, amount, tax/debt allocation, offsets, refunds and unallocated receipts.
- Filed VAT return identifiers, periods, amendments, payable/carry-forward figures and filing timestamp.
- Income-tax assessment and available previous advance credit.
- Employment taxable pay and salary withholding, if supported; otherwise a separate employer certificate is required.
- AFM binding, retrieval time, completeness/pagination and original source references.

Keep three separate quantities in the tracker: official outstanding assessments, the reconciled position of filed periods, and future-year forecasts. Deduplicate by source identifiers and do not subtract a bank payment again after an official balance has already incorporated it. Unknown/partial results must not become zero balances.

## Greek request to AADE — prepared, not sent

Θέμα: Δυνατότητα εξουσιοδοτημένης ανάγνωσης προσωπικού φορολογικού λογαριασμού μέσω API/web service

Διατηρώ ατομική επιχείρηση και αναπτύσσω τοπική εφαρμογή προσωπικής οικονομικής παρακολούθησης, αποκλειστικά για τα δικά μου φορολογικά δεδομένα. Χρησιμοποιώ ήδη τη διεπαφή myDATA για ανάγνωση παραστατικών.

Υπάρχει εγκεκριμένη υπηρεσία ή διαδικασία χορήγησης πρόσβασης μόνο για ανάγνωση σε βεβαιωμένες οφειλές, δόσεις, πληρωμές και κατανομή τους ανά φόρο/περίοδο, συμψηφισμούς/επιστροφές, υποβληθείσες δηλώσεις ΦΠΑ και πράξεις προσδιορισμού φόρου εισοδήματος;

Παρακαλώ ενημερώστε με για την επιλεξιμότητα φυσικού προσώπου με επιχειρηματική δραστηριότητα, την αρμόδια υπηρεσία, τα απαιτούμενα δικαιολογητικά/νομική τεκμηρίωση, τον τρόπο αυθεντικοποίησης και ανάκλησης πρόσβασης, καθώς και τυχόν τεχνική τεκμηρίωση, περιβάλλον δοκιμών ή εγκεκριμένους ενδιάμεσους. Δεν ζητείται υποβολή δηλώσεων ή εκτέλεση πληρωμών.

## Greek request to an accounting-platform provider — prepared, not sent

Θέμα: Τεκμηριωμένη διασύνδεση μόνο για ανάγνωση στοιχείων φορολογικού λογαριασμού

Θέλουμε να συνδέσουμε τοπική εφαρμογή προσωπικής οικονομικής παρακολούθησης με τα δεδομένα του συγκεκριμένου φορολογουμένου που ήδη τηρούνται στην πλατφόρμα σας, με την απαιτούμενη εξουσιοδότηση.

Διαθέτετε υποστηριζόμενο API ή δομημένη εξαγωγή για τις αντλημένες οφειλές της ΑΑΔΕ (όχι την καρτέλα αμοιβών του λογιστικού γραφείου), δόσεις, πληρωμές/συμψηφισμούς, κατανομές ανά φόρο και περίοδο, υποβληθείσες δηλώσεις ΦΠΑ και εκκαθαριστικά; Περιλαμβάνονται φορολογητέες αποδοχές και παρακράτηση μισθωτής εργασίας;

Παρακαλώ αποστείλετε τεκμηρίωση endpoints και αυθεντικοποίησης, ανωνυμοποιημένο δείγμα απάντησης, διαθέσιμα δικαιώματα μόνο ανάγνωσης ανά ΑΦΜ, περιορισμούς χρήσης/κόστους και συχνότητας ενημέρωσης. Παρακαλώ διευκρινίστε επίσης πώς αντλούνται τα δεδομένα από την ΑΑΔΕ, ποια εξουσιοδότηση απαιτείται και αν/πού αποθηκεύονται κύριοι κωδικοί Taxisnet. Απαιτείται δυνατότητα ανάκλησης και απαγόρευσης υποβολών/πληρωμών για την εφαρμογή μας.

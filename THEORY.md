1. The theory, and the thinking behind the plan
The whole design rests on one idea: an advertised APY is a noisy signal that drifts back towards normal, and sorting by it picks noise and risk. Everything else in the plan either measures that honestly or tries to exploit it.

Where yield comes from. A pool's APY has two parts. Base APY is paid by real activity, such as borrowers paying interest or traders paying swap fees. It lasts as long as the activity does. Reward APY is a promotion: the protocol issues its own token and hands it to depositors, so the reward per dollar is roughly the value of those tokens divided by TVL. Two forces push it down. Capital flows in, so the same rewards are split thinner. And the reward token tends to fall in price as recipients sell it. A high reward APY therefore partly destroys itself.

There's also an equilibrium argument. A yield far above similar pools is one of two things. Either it's temporary, and inflows will compete it away. Or it's payment for a risk such as a contract bug, a stablecoin losing its peg or thin liquidity. The market pays you more to hold something that might blow up.

Why "top 30 by APY" fails, statistically. Think of observed APY as three parts added together: a lasting level, a temporary spike, and noise. When you take the top 30 of 15,000, you mostly pick the pools with the biggest spikes and the most noise, not the highest lasting levels. Next month the spikes fade and the picks fall back towards average. This is regression to the mean (the winner's curse). On top of that, the rule picks the riskiest pools, because risk is part of why their rates are high. So the naive rule promises more than it delivers by construction.

The model's job is to estimate the lasting part: the expected realised yield, given what was known at t. It uses clues that separate lasting yield from temporary yield:

the base/reward split
how stable APY has been
the pool's age
whether TVL is flowing in, which dilutes rewards
where the pool ranks against others on the same day
It estimates risk separately.

This is also why R2 (top base APY among pools over $10M) is in the plan. Sorting by base APY already strips out most of the temporary part. If B beats A but not R2, the honest conclusion is "the base/reward split does the work and the model adds little." That's a legitimate finding, and graders reward saying it.

Decision theory. This is top-K selection under a capacity limit. Only the order within each date matters; the model's predicted levels don't need to be accurate. That's why the metrics are about the top K (mean realised yield of the 30, Precision@K), not RMSE over all 15,000 pools. A model can predict levels badly overall and still pick a good 30, and the reverse is also possible.

The score ŷ − λ·p̂ is a trade-off between yield and risk. λ is the price you put on a collapse, in APY points. At λ = 0 you ignore risk, and as λ rises you give up yield for safety. Keeping yield and collapse as two separate models makes λ a visible dial instead of something buried inside one blended target.

Why trees, with ridge as the check. The danger patterns combine features: a high reward share is risky mainly when TVL is also falling. Gradient-boosted trees find combinations like that without you building them by hand. Ridge is the check: if ridge does about as well as LightGBM, the non-linear model isn't buying anything and the simpler model wins.

Markets change over time. In 2022 most yields were low. In 2025 a different set of rates was normal. A model trained on raw APY levels learns what "normal" was in its training years, and that may not carry over. Ranking each pool against the others on the same day makes the features relative, which matches the decision, since the decision is also relative.

Leakage and time. The panel is ordered in time, and pools on the same date move together. Random k-fold would put 2025 rows in training while testing on 2023, so the model would learn about a future market. Hence splits by time.

The outcome windows also overlap. Decision t's 30-day window runs into the next month, so its label carries information from the period you're validating on. That's why training rows are dropped when their window hasn't closed before the validation month (the "purge", from López de Prado's purged cross-validation). There are other ways to leak:

Snapshot fields computed today are the textbook leak.
LLM knowledge is the subtle one: the model's weights were trained after t.
Holdout data you look at repeatedly and then tune against stops being a test set and becomes training data.
The lock file is a form of pre-registration: you commit to a configuration before seeing the result.

Uncertainty. The 30 pools in a month share the same market shock, so they're not 30 independent observations. The unit that's roughly independent is the month, and you have 22 of them. Hence the bootstrap over months.

The comparison is paired: A and B face the same month, so subtracting one from the other cancels the shared market move and leaves the difference you care about.

Survivorship. You only see pools that exist today. Pools that died completely are mostly missing, so any risk-loving rule looks better in the backtest than it really was. Measure how big the gap is, say so, and let the hourly snapshots fix it from now on.

e-means. k-means looks for centres that minimise the squared distance from each point to its nearest centre. Lloyd's algorithm alternates two steps over the full dataset, typically for 25 passes: assign every point to a centre, then recompute the centres.

e-means works on mini-batches instead. It updates each cluster's sum and count with an exponential moving average. It also revives dead clusters, and scaling laws auto-set batch and step from (n, k, T), so no hyperparameter sweeps are needed.

The point of using it here is a vocabulary of shapes. Each pool's last 30 days of APY and TVL becomes a vector, and clustering those vectors turns them into a set of recurring shapes. A pool's current shape becomes a feature. It captures patterns that mean, SD and slope miss, such as "spike, then decay." The clusters are fitted on past data only, and they stay in the model only if the ablation shows they help.

LLMs. Language models are good at turning structured facts into readable explanations. They're bad measuring instruments: they can invent things, they have no link to observed outcomes, and they already know the future relative to your backtest. So the design treats them as narrators with a verifier. The number-grounding check is a cheap test that the text is faithful to the data. A critic on a different provider makes shared errors less likely, because its training is different. It still isn't evidence that the picks were good.

Why the plan is ordered the way it is:

Core first, extras after the freeze. The rubric rewards fit and evaluation, not size.
Contracts first. Once the four file layouts are fixed, four workstreams can build in parallel. A 200-pool sample means nobody waits for the three-hour data pull.
Freeze plus hashes. The results must be reproducible, and DefiLlama's data changes daily.
A gate after every phase, each with a check that can fail. Examples are the future-shuffle test and the lock test. Trust is earned by tests rather than asserted.
The same code for the backtest and the live scorer. The live system then tests exactly what was backtested, with no drift between the two.
Graceful fallback. run_all.py needs no network or API keys, the router falls back to the local model, and the dashboard works without LLMs. The extras can't break the graded part.
2. The high-level design
The design has six layers, one above the next, plus guards that apply to all of them. Here's the layered view:

Two paths run through these layers.

The offline path is the graded one: backfill, frozen snapshot, research core, metrics, then figures and slides. It runs once, produces every number you present, and can be rebuilt from the frozen files with one command.

The online path is the live one. ingestd writes hourly snapshots into the live store. On the 1st of each month the scorer runs the same panel and feature code with the locked model and writes shortlists to the ledger, which fills in outcomes 30 days later. The dashboard reads both paths. LLM briefs attach to both, as display text only.

Six principles hold the design together:

Data flows one way. Numbers are created once, in the research core, and only read below it. That's the structural guarantee behind "LLMs never produce numbers": there's no route by which a lower layer can change one.
Artefacts don't change once written. The frozen snapshot is hashed, the lock file is fixed before the holdout run, and the ledger is append-only. Anything that can be re-checked can be trusted.
One code path, two schedules. The backtest and the live scorer share the feature and outcome code. A forward result therefore tests exactly what was backtested.
Contracts and config over code. File layouts, endpoints, rate limits, K and the λ grid all live in files. That's why the workstreams can run in parallel, and why a moved endpoint or a changed free-tier limit costs one line.
Each language does what it's good at. Python handles the analysis (LightGBM, Faiss, Polars). Rust runs the long-lived I/O services (ingest, router, api), where steady memory use and concurrency matter on an 8 GB machine.
Graceful fallback. Every layer below Outputs is optional to the grade. If the router, the LLMs or the API fail, the graded artefact still runs.
This is how it maps onto the brief:

Ingest and Store cover "assemble real public data and document its sources".
Research core covers the formulation, the baseline, evaluation on unused evidence, and the two-approach comparison.
Outputs are the submitted dataset and script.
The Guards band enforces "only information available before the outcome" and "no invented ground truth" as tests, not promises.
Serving and Presentation support the talk and the "what's left" answer. They earn no marks on their own.
3. The problem statement
Slide-ready version. A treasury holding idle stablecoins can actively manage only 30 DeFi yield positions at a time, out of roughly 15,000 pools that each advertise an interest rate. Advertised rates are a poor guide. Much of a high rate is temporary token rewards that shrink as capital arrives, and the highest rates cluster in the pools most likely to collapse. We ask whether a ranking built only from information available on each monthly decision date can pick 30 pools that deliver more realised yield, with fewer collapses, than the 30 highest advertised rates. We also ask how much of any gain a simple rule already captures.

Why this problem. It fits the brief exactly: far more opportunities than capacity, a real decision, and a limit (K) you can defend.

The outcome is observable. DefiLlama publishes the daily APY and TVL each pool actually had, so you evaluate against what happened without inventing labels.
The data is public, free and long enough. It supports about 54 monthly decisions, with 22 kept back as an untouched test.
The naive baseline is what people really do. Yield aggregators sort by APY, so beating it means something.
There's an economic reason to expect the naive rule to fail. You're testing a hypothesis, not fishing for a pattern.
What's happening underneath. The market for yield works like a market for any return. Prices adjust, money chases the top rates, and the top rates shrink as it arrives. Base yield comes from borrowing and trading demand, so it lasts. Reward yield comes from token issuance, so it fades as TVL dilutes it and the token's price falls. Rates far above their peers are either fading or paying for risk.

A rule that ranks by today's headline rate keeps catching rates at their peak. It also concentrates the shortlist in the pools most exposed to a crash or an exploit. Your model is an attempt to see through the headline: to estimate what a pool will actually pay over the next 30 days, and how likely it is to blow up, using only that day's evidence.

What you're trying to achieve. The main claim to test: over the 22 held-out months, the model's top 30 earns a higher mean realised yield than the top 30 by APY, with no higher collapse rate. The bootstrap interval on the monthly difference shows whether the gain is real or one lucky stretch. The sharper test is against R2. Beating the base-APY rule is what would show the model adds something beyond "ignore the promotional part."

Beyond that, the analysis should show how the two shortlists differ and why, and where the approach breaks down: market crashes, brand-new pools, exploits.

It's equally important to say what you're not claiming:

not total return including token price moves
not predicting hacks
not position sizing
not a recommendation to invest
A negative result also counts. If the model can't beat R2, then "the base/reward split carries most of the signal" is a clear, defensible conclusion. The brief grades exactly that kind of clarity.
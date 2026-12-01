# Picking Where to Deposit: 12-minute presentation plan

Three speakers with **4 minutes each**: 17 slides, 5 for Parth, 7 for Ishan and 5 for Sarthak. Each script is about 504–518 words without its ✂ lines, about 3.7–3.8 minutes at a steady presenting pace (~135 words a minute). That leaves 15–25 seconds per speaker for clicks and handoffs, and live talks usually run slower than rehearsals. **The ✂ lines are cut by default**: say them only if a timed rehearsal comes in short.

**Units, said the same way by everyone.** Every yield here is an APY, a yearly rate. "B paid 177.6%" means its picks earned at an annualised 177.6% over their 30 days. The B − A gap of **+5.57** is in **percentage points of APY**, averaged over the 22 months. It is *not* 5.57% extra return each month: one 30-day hold at +5.57 APY points is about +0.46% of the money.

| Time | Speaker | Part | Slides |
|---|---|---|---|
| 0:00 – 4:00 | **Parth** | The problem and the theory | 1 – 5 |
| 4:00 – 8:00 | **Ishan** | The technical build | 6 – 12 |
| 8:00 – 12:00 | **Sarthak** | The experiment and the results | 13 – 17 |

**Timing checkpoints.** Parth hands over by **4:00**, Ishan by **8:00**. Ishan should reach slide 9 (LightGBM) by about **5:40**. Sarthak should be on slide 16 (robustness) by **10:50**.

Every number below comes from `reports/metrics.json`, `reports/selection.json`, `reports/sensitivity/*` and `data/frozen/MANIFEST.json` (holdout scored 24 Nov 2026, lock `8ee1021f…`). Please don't round them differently on the slides from how they're said.

---

## Part 1 · Parth: the problem and the theory (0:00 – 4:00)

### Slide 1 · Title (0:00 – 0:20)
**On screen:** "Picking Where to Deposit", the team names, and one line: *15,000 places to earn yield. Room for 30.*

> Good morning. Imagine you run the treasury of a company that holds spare money in stablecoins, crypto dollars. There are about fifteen thousand places on the internet where you can deposit them and earn interest. You can only manage thirty. Which thirty do you pick? That is our project.

### Slide 2 · The decision (0:20 – 1:15)
**On screen:** a simple diagram: *1st of the month → pick 30 eligible pools using only what is known that day → hold 30 days → judge by what they actually paid, and whether they collapsed.* Optional: a 10-second screen recording of the dashboard's landing-page animation (`/`, "Replay"), which shows rule A and the model each picking 30 from a real month's pools.

> Each of these places is a DeFi *pool*: a smart contract where people deposit money together, and every pool advertises a yearly rate, its APY. On the first of every month our treasury picks thirty pools and holds them for thirty days, using only information published *before* that day.
>
> A good decision has two parts. The pools should actually *pay* a high yield over those thirty days, not just advertise one. And they should not *collapse*: the money in the pool falling below half within the month, or the pool disappearing.
>
> The obvious rule, and the one yield websites use, is to sort by advertised APY and take the top thirty. We call that **rule A**. Our question: can a model that reads the same public information more carefully pick a better thirty?

### Slide 3 · Where yield comes from (1:15 – 2:15)
**On screen:** `APY = base APY + reward APY`, with two arrows labelled *dilution* and *token selling*, and one line: *"A rate far above its peers is either temporary or payment for risk."*

> An advertised APY has two parts. **Base APY** is paid by real activity, borrowers paying interest or traders paying fees. **Reward APY** is a promotion: the project pays you in its own token to attract deposits.
>
> Rewards tend to destroy themselves. Money flows in to chase the rate, so the same rewards are split among more dollars, and people sell the reward tokens, so their price falls.
>
> There is also a basic economic argument. If a safe deposit paid far more than every similar one, money would pour in until it didn't. So a rate that stands far above its peers is usually one of two things: it is **temporary**, or it is **payment for risk**, something that might blow up. Either way, sorting by headline rate should go wrong.

### Slide 4 · Why the top of the list disappoints (2:15 – 3:25)
**On screen:** `docs/explainer/figures/rtm.svg` (advertised vs paid by APY percentile). Big numbers: *top 30 advertised **230.9%**, paid **172.0%***.

> The statistical name for this is **regression to the mean**, or the winner's curse. Think of today's APY as a lasting level, plus a temporary spike, plus noise. If you take the top thirty out of thousands, you mostly select the biggest spikes and the luckiest noise, and next month those fade.
>
> This chart is our own data. Pools sorted by how their APY ranked that day: at the bottom they actually paid *more* than they advertised, and at the top they paid *less*. The top thirty each month, exactly what rule A picks, advertised **230.9%** on average and paid **172.0%**. Only three quarters of the promise.
>
> ✂ One more idea matters. This is a *ranking* problem, not a prediction problem. We don't need to know exactly what each pool pays, only which thirty pay the most. So we judge methods by what their top thirty earned, not by average error.

### Slide 5 · What we set out to test (3:25 – 4:00)
**On screen:** three hypotheses as a checklist.
1. The model's top 30 earns **more realised yield** than rule A.
2. …with a **lower collapse rate**, which is what its collapse penalty is for.
3. …and it beats a strong simple rule, **R2**, on realised yield: the highest *base* APY among pools over $10M.

> So we tested three things. Does a model beat rule A on what pools actually pay? Do its picks collapse less often? And does it beat a smart simple rule, R2, which ignores the promotional part and sticks to big pools? If a one-line rule did as well, the model wouldn't be worth it.
>
> Spoiler: two of the three held, modestly, and the one that failed is the most interesting. Ishan will show you how we built it, and how we kept the test honest.

*Word count ≈ 504 without the ✂ lines (≈ 3.7 min), 548 with them.*

---

## Part 2 · Ishan: the technical build (4:00 – 8:00)

Seven slides in four minutes, so they move quickly: slides 9 and 10 (LightGBM, e-means) get the most time, and the rest are short.

### Slide 6 · The data (4:00 – 4:35)
**On screen:** pipeline strip *Fetch → Freeze → Panel → Models → Choose on 2024 → Lock → Score once*. Data box: **14,920 pools listed · 7,483,317 daily rows · Feb 2022 – Nov 2026**.

> Thanks, Parth. Everything comes from DefiLlama's free yields API: the daily history of *every* listed pool, because small pools are the ones that collapse. That is **14,920** pools and **7.48 million** daily rows. We **froze** it into fingerprinted Parquet files, and dropped the list's "as of today" statistics, which would leak the future into a 2025 decision.

### Slide 7 · The panel: features and outcomes (4:35 – 5:15)
**On screen:** one row of the panel, split down the middle: *features (before t)* | *outcomes (after t)*. Below it: **55 decision dates · 67,944 eligible pool-months**.

> We build a **panel**: one row per eligible pool per month, **67,944** rows over **55** decision dates. Each row has **22 features**, all from days *before* the 1st: today's APY and its base/reward split, recent averages, volatility and trend, age, size and money flows, chain and project, and the pool's percentile among that day's pools.
>
> And three **outcomes** from after it: the realised yield over thirty days, whether it collapsed, and whether it was "good", above the month's median and not collapsed. Daily APYs are capped at 1,000%.

### Slide 8 · The models (5:15 – 5:40)
**On screen:** `score = ŷ − λ · P(collapse)`. A small table of the six approaches: A, R1, R2, **B**, C, B lin.

> B ranks by **predicted yield minus λ times the predicted chance of collapse**; λ is the price of a collapse in APY points. Five others compete: A; R1, the largest pools; R2, the base-rate rule; C, B with at most three pools per project; and B-lin, the same predictions from linear models, whose own λ came out at **zero**.

### Slide 9 · LightGBM: how B predicts (5:40 – 6:25)
**On screen:** a row of small trees, each fixing the last one's errors (*300 trees · learning rate 0.05*); the Huber loss (squared up to **10 APY points**, linear beyond); the tuning grid (*15 or 31 leaves × 50 or 200 pool-months per leaf*, picked on 2024); and the result: **within-month Spearman 0.95 (LightGBM) vs 0.92 (linear)**.

> Both predictions come from **LightGBM**, gradient-boosted trees. It builds **300** small decision trees one after another, each one correcting what the previous ones got wrong. Trees find combinations by themselves: a high reward share is dangerous mainly when money is also leaving the pool.
>
> The yield model uses a **Huber loss**: errors up to ten APY points count squared, bigger ones only linearly, so a few absurd pools can't dominate. We tuned only tree size and pool-months per leaf, on 2024. The yield model ranked each month's pools with a Spearman correlation of **0.95**, against **0.92** for the linear version.

### Slide 10 · e-means: the shape of the last 30 days (6:25 – 7:10)
**On screen:** one pool-month as **60 numbers** (30 days of APY + 30 daily TVL changes, each standardised); **64 shapes** from e-means on **401,640** windows in **0.64 s** (Lloyd's k-means: 1.31 s, practically the same error); collapse after a shape ranged **5.8% – 21.7%**; the 2024 ablation **314 vs 318 good picks of 360 → dropped**.

> Our unusual feature was **motifs**. Each pool's last thirty days becomes sixty numbers: thirty days of APY and thirty daily changes in its money, each standardised, so only the *shape* is left. We clustered them into **64** recurring shapes with **e-means**, a mini-batch k-means from Meta: **401,640** windows in **0.64 seconds**, half the time of classic k-means, with practically the same error.
>
> Some shapes really are warnings: between **5.8%** and **21.7%** of the pool-months after them collapsed. But on 2024 they didn't improve the picks: **314** good picks out of 360 with them, **318** without. So we dropped them.

### Slide 11 · Keeping the test honest (7:10 – 7:45)
**On screen:** a timeline bar: *training → 2024 validation (all choices) → Jan 2025 – Oct 2026 holdout (scored once)*. Badges: *purged folds · lock (SHA-256) · 25 tests*.

> To prevent leakage, every choice, the tree sizes, λ = **40** and dropping the motifs, was made on the **twelve months of 2024 only**, in four quarterly folds, each training only on months whose outcome had already closed. Then we wrote a **lock**, like pre-registration: config, choices, and fingerprints of the data and the code. The holdout, **22 months from January 2025 to October 2026**, refuses to run without it and was scored exactly once. Twenty-five tests guard this; one scrambles all future data and proves every feature stays bit-identical.

### Slide 12 · Reproducible, and explorable (7:45 – 8:00)
**On screen:** a screenshot of the dashboard Explorer (the 3D cloud), plus `python run_all.py --check  →  ~2 minutes, no network`.

> It all rebuilds in about two minutes, offline, and the dashboard shows every pool and every pick in 3D. Sarthak will tell you what happened.

*Word count ≈ 518 (≈ 3.8 min) over seven slides, so about 15 seconds are left for clicks and the handoff. If a rehearsal runs long, shorten slide 7 first: the outcomes are on screen.*

---

## Part 3 · Sarthak: the experiment and the results (8:00 – 12:00)

### Slide 13 · The headline (8:00 – 9:00)
**On screen:** `reports/figures/fig1_monthly_yield.png` (or the dashboard Verdict chart). Three big numbers: **B 177.6% APY** · **A 172.0% APY** · **+5.57 APY points (95% CI +2.89 to +8.51)**.

> Thanks, Ishan. Over the twenty-two held-out months, the model's thirty picks paid an average APY of **177.6%**, against **172.0%** for rule A: **5.57 percentage points** higher, averaged over the months.
>
> Is it luck? The thirty pools in a month share the same market, so the real unit is the month: twenty-two observations. We compare A and B within each month, which cancels the market's shared move, and bootstrap those twenty-two differences. The 95% interval is **+2.89 to +8.51**, entirely above zero. B won **17 of 22 months**, with a Wilcoxon p-value of **0.0003**. And on 2024, where every choice was made, the gap was **+4.65**, so the holdout confirms validation rather than contradicting it.
>
> ✂ B trailed A in only five months, the worst by 1.3 points, while its best month, June 2026, was 23.7 points ahead.

### Slide 14 · How it wins (9:00 – 9:50)
**On screen:** `docs/explainer/figures/promised.svg` and `reports/figures/fig7_swaps.png`. Numbers: *A kept 75% of its headline, B 83%, R2 94%*. *Dropped from A: 72.8% · Added by B: 95.5%.*

> Where does the gain come from? Look at promised versus paid. A's lists advertised 230.9% and kept **75%** of it. B advertised *less*, 213.0%, and kept **83%**. R2, built on base rates, kept 94%. Exactly what Parth's theory predicted.
>
> B and A share about 23 of their 30 pools each month (Jaccard 0.61). B's whole advantage comes from swapping about seven. Over the holdout, the pools B threw out of A's list paid **72.8%**, and the pools it put in paid **95.5%**.

### Slide 15 · What did *not* work (9:50 – 10:50)
**On screen:** `reports/figures/fig2_summary.png` (yield and collapse share for all six approaches). Four short lines, each with a ✗ or ✓.

> Now the honest part. Our second hypothesis **failed**: B is *not safer*. **17.4%** of its picks collapsed against **17.1%** for A, practically the same. The gain came from yield, not from avoiding disasters.
>
> Second, the fancy model wasn't needed. The linear version, B-lin, did slightly *better*: **179.5%**, **+7.46** points against A. And remember its λ was zero: it ignored collapse risk completely, and its picks still collapsed exactly as often as B's, **17.4%**. So B's collapse penalty bought no safety; the value is in the yield features, not in the trees or the penalty.
>
> Third, R2. In yield, B crushed it: R2 paid only **40.0%**. But R2's picks collapsed just **8.0%** of the time. That is consistent with the risk premium from the theory: B's extra yield comes with more risk. And diversification, approach C, cut collapses to **13.8%**, but cost about **14 points** of yield.

### Slide 16 · Does it survive other choices? (10:50 – 11:30)
**On screen:** `reports/figures/fig9_sensitivity.png`. Two lines: *Only pools ≥ $10M: **+0.89** (CI +0.01 to +1.83)* · *No APY cap: +65.85, CI +3.78 to +183.9 (noise)*.

> We stress-tested it, under the same lock. If we only allow pools with at least ten million dollars, the kind a real treasury could use, the edge shrinks to **0.89 points**, barely above zero. So most of the advantage lives in small pools. Without the 1,000% cap, the averages are dominated by a few absurd outliers and the interval becomes enormous; the cap is what makes the averages meaningful. And the list size doesn't change the story: B stays ahead of A with ten picks and with fifty.

### Slide 17 · Conclusion (11:30 – 12:00)
**On screen:** three takeaways and one line of limitations: *survivorship bias · APY ≠ total return · capacity*.

> So: headline rates overstate what pools pay. A model that reads a pool's history beats the naive rule, reliably but modestly, through yield, not safety, and a simple model is enough. The limits: our data mostly misses pools that died before the snapshot, so collapse rates are lower bounds; APY isn't total return; and the edge is mainly in small pools. The real test is a live ledger going forward. Thank you, and we're happy to take questions.

*Word count ≈ 508 without the ✂ line (≈ 3.8 min), 531 with it.*

---

## Slides and visuals checklist

**The deck is built:** `presentation/deck.pptx`, 17 slides in the dashboard's design language, with each speaker's script from this file in the speaker notes. Its charts are native PowerPoint charts drawn from the pipeline's files, not the images below, so they can be edited in place. To rebuild it after the pipeline or this script changes: `.venv/Scripts/python presentation/deck_data.py`, then `cd presentation`, `npm install` and `npm run build`. The table lists the original figures, in case anyone wants them for a handout.

| Slide | Visual | Where it is |
|---|---|---|
| 2 | (optional) A and B each picking 30 from a real month | screen-record the dashboard landing page (`/`), then press "Replay" |
| 4 | Advertised vs paid by APY percentile | `docs/explainer/figures/rtm.svg` (also in the PDF, Chapter 11) |
| 6 | Pipeline strip | draw in the slide tool, or screenshot the dashboard *Method → Pipeline* |
| 9 | LightGBM: boosting, Huber loss, tuning | built in the deck from `config/default.yaml` and `reports/selection.json` |
| 10 | e-means motifs: one pool-month as 60 numbers, the 64 shapes | `docs/explainer/figures/motif_shapes.svg`, `motif_scatter.svg`; dashboard *Method → Motifs* |
| 11 | Train / validate / holdout timeline | `docs/explainer/figures/timeline.svg` |
| 12 | 3D opportunity cloud | dashboard *Explorer*, or `docs/explainer/figures/shot_cloud.png` |
| 13 | Monthly yield, B vs A, with gap bars | `docs/explainer/figures/monthly.svg` or `reports/figures/fig1_monthly_yield.png` |
| 14 | Promised vs paid; the swap | `docs/explainer/figures/promised.svg`, `docs/explainer/figures/swap.svg` |
| 15 | All approaches: yield and collapse | `docs/explainer/figures/summary.svg` or `reports/figures/fig2_summary.png` |
| 16 | Sensitivity runs | `reports/figures/fig9_sensitivity.png`, `docs/explainer/figures/forest.svg` |

The deck uses the dashboard's colours: **B pink, A ink (white on dark slides), R2 blue**, C pale pink, R1 grey, B lin deep rose. The PDF's figures (`docs/explainer/figures/`) still use the older palette (A deep teal, R2 mustard), so if you paste one of them into a slide, say so rather than recolouring it.

---

## Likely questions and who takes them

| Question | Who | Short answer |
|---|---|---|
| Why not just pick the highest APY? Isn't that what people do? | Parth | Regression to the mean: the top 30 kept only 75% of what they advertised (230.9% → 172.0%). |
| Why is collapse "TVL below half"? | Parth / Ishan | It's objective and computed the same way for every method from published data; we never hand-label. It's a proxy: some benign outflows count, and some partial depegs are missed. |
| How do you know there's no look-ahead? | Ishan | Features use only days before t; a test scrambles all future data and checks every feature is bit-identical; snapshot fields are dropped; folds are purged; the holdout ran once under a lock. |
| Why λ = 40, the edge of the grid? | Ishan | It won on 2024 Precision@30 (318/360). A wider grid keeps raising Precision while yield falls, because "good" only needs the median yield, so we kept the brief's grid; a second criterion (max yield with collapse ≤ A's) also picks 40. |
| A Spearman of 0.95: isn't that too good? | Ishan | It ranks *all* of a month's eligible pools, and pool yields are very persistent, so most of that order is already in recent APY. The hard part is the top 30, where the spikes sit; that's why every method is judged by what its top 30 earned, not by correlation. |
| Why did motifs get dropped? | Ishan | The pre-set ablation on 2024: 314 vs 318 good picks out of 360, within the noise (a different machine moved results by about one pick). |
| Is +5.57 points meaningful? | Sarthak | It's 5.57 percentage points of APY. Per 30-day hold that's ~0.46% of the money, about $4,600 a month per $1M, *if* it could be deployed at that scale, which the $10M run says it mostly can't. |
| Did it hold over time, and how bad were the losing months? | Sarthak | Both years: +5.63 in 2025, +5.50 in 2026. B trailed A in 5 of 22 months, the worst by 1.3 points; its best month, June 2026, was 23.7 points ahead. |
| Why did the linear model do better? | Sarthak | The signal is in the features (recent averages, volatility, trend, size, ranks); a weighted sum captures it. The intervals overlap, so call them equal. |
| Why is B-lin's λ zero? | Ishan | Same procedure as B's λ = 40, on 2024: the linear model's Precision@30 was highest at λ = 0 (86.1%, tied with λ = 5), so the lock fixed λ = 0. Its holdout collapse share (17.4%) matched B's anyway. |
| Would you invest with this? | Sarthak | Not as-is: survivorship bias makes collapse rates lower bounds, APY ignores price risk, and the edge shrinks in pools large enough to use. A live paper-trading ledger is the next step. |
| How many observations? | Sarthak | 22 months, not 660 picks, because the 30 pools in a month share one market. That's why we bootstrap months. |

---

## Quick number sheet (for everyone)

| | Value |
|---|---|
| Pools listed / with history | 14,920 / 14,916 |
| Daily rows | 7,483,317 (2022-02-11 to 2026-11-24) |
| Panel | 67,944 eligible pool-months, 55 decision dates |
| Holdout | Jan 2025 – Oct 2026, 22 months, scored once (lock `8ee1021f…`) |
| B / A / B lin / C / R2 / R1 realised APY (top 30) | 177.6% / 172.0% / 179.5% / 158.3% / 40.0% / 2.3% |
| Collapse share B / A / C / R2 | 17.4% / 17.1% / 13.8% / 8.0% |
| B − A (APY points) | +5.57 [+2.89, +8.51], 17 of 22 months, p = 0.0003; 2025 +5.63, 2026 +5.50 |
| B lin − A | +7.46 [+4.89, +10.24], 20 of 22 months; B lin λ = 0 (B λ = 40) |
| B − R2 | +137.6 [+116.8, +159.6] |
| C − A | −13.71 [−22.60, −5.69] |
| Advertised → paid (kept) | A 230.9 → 172.0 (75%) · B 213.0 → 177.6 (83%) · R2 42.4 → 40.0 (94%) |
| Swap | dropped from A 72.8% · added by B 95.5% · Jaccard 0.61 |
| Only TVL ≥ $10M, B − A | +0.89 [+0.01, +1.83] |
| 2024 validation | B 141.2% vs A 136.5% (+4.65); λ = 40; 318/360 good picks |
| Top K = 10 / 50, B vs A | 302.1% vs 291.2% / 136.8% vs 133.2% |

## Rehearsal tips
- Rehearse with a timer and say the handoff lines word for word; handoffs are where 12-minute talks lose 30 seconds.
- Each speaker should own their slide clicker section; the next speaker stands up during the last sentence of the previous part.
- Say numbers once, slowly, and let the slide carry the rest. If you go over, drop the ✂ lines first.
- Sarthak's slide 15 (what didn't work) is a strength, not an apology: the brief rewards stating negative results clearly.

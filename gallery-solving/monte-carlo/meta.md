---
title: Riemann sums and Monte Carlo
description: "The midpoint rule: N bars, each as tall as the function in its middle. The bars merge as N grows."
---

**Riemann, 1D:** The midpoint rule: N bars, each as tall as the function in its middle. The bars merge as N grows.

**Riemann, 2D:** The same rule on a square: an N × N grid of boxes under the graph. Drag to turn it.

**Monte Carlo, 1D:** Monte Carlo: random samples, each a bar of height f(x) and width 1/(N p(x)), so its area is its share of the estimate.

**Monte Carlo, 2D:** Samples thrown into a region a grid would not fit: each a cylinder whose volume is its share. Drag to turn it.

**dimension:** Error against cost, one curve per dimension: the grids flatten as d grows, Monte Carlo keeps slope −1/2.

**importance, one density:** Sample from a normal that narrows onto the bump; each sample pays with its width, 1/(N p).

**importance, uniform vs normal:** The same random numbers, mapped two ways: uniform across the interval, or normal around the bump.

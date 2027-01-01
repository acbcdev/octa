import { describe, expect, it } from "vitest"
import { isInvestmentsPath, isValidDeepLink, route, ROUTES, sectionBoundaryKey } from "@/routes"

describe("routes", () => {
  it("builds canonical URLs", () => {
    expect(route.home()).toBe("/")
    expect(route.home({ newNotebook: true })).toBe("/?new=1")
    expect(route.home({ arrange: true })).toBe("/?arrange=1")
    expect(route.home({ newDue: true })).toBe("/?due=1")
    expect(route.login()).toBe("/login")
    expect(route.login("/notebook/nb1?focus=1")).toBe("/login?next=%2Fnotebook%2Fnb1%3Ffocus%3D1")
    expect(route.notebook("nb1")).toBe("/notebook/nb1")
    expect(route.notebook("nb1", "n1")).toBe("/notebook/nb1/n1")
    expect(route.note("n1", "nb1")).toBe("/notebook/nb1/n1")
    expect(route.note("n1", null)).toBe("/note/n1")
    expect(route.note("n1")).toBe("/note/n1")
    expect(route.chat("c1")).toBe("/chat/c1")
    expect(route.investments()).toBe("/investments")
    expect(route.investments("a1")).toBe("/investments/a1")
    expect(route.habits()).toBe("/habits")
  })

  it("identifies investments paths strictly", () => {
    expect(isInvestmentsPath("/investments")).toBe(true)
    expect(isInvestmentsPath("/investments/todo")).toBe(true)
    expect(isInvestmentsPath("/investments/a1")).toBe(true)
    expect(isInvestmentsPath("/investments-other")).toBe(false)
    expect(isInvestmentsPath("/")).toBe(false)
  })

  it("computes stable ErrorBoundary keys per section", () => {
    expect(sectionBoundaryKey("/")).toBe("")
    expect(sectionBoundaryKey("/notebook/nb1")).toBe("notebook/nb1")
    expect(sectionBoundaryKey("/notebook/nb1/n1")).toBe("notebook/nb1")
    expect(sectionBoundaryKey("/notebook/nb1/n2")).toBe("notebook/nb1")
    expect(sectionBoundaryKey("/notebook/nb2/n1")).toBe("notebook/nb2")
    expect(sectionBoundaryKey("/note/n1")).toBe("note/n1")
    expect(sectionBoundaryKey("/investments")).toBe("investments")
    expect(sectionBoundaryKey("/investments/a1")).toBe("investments")
    expect(sectionBoundaryKey("/investments/todo")).toBe("investments")
  })

  it("validates deep links against protocol-relative and non-path values", () => {
    expect(isValidDeepLink("/notebook/nb1")).toBe(true)
    expect(isValidDeepLink(ROUTES.habits)).toBe(true)
    expect(isValidDeepLink("//evil.example")).toBe(false)
    expect(isValidDeepLink("https://evil.example")).toBe(false)
    expect(isValidDeepLink("")).toBe(false)
    expect(isValidDeepLink(null)).toBe(false)
  })
})

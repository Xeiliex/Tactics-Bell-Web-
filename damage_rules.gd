extends RefCounted

const HOLY = ["holylight","strike","holyblade","smite","holywrath","holyguard","holyjudgment",
	"purge","sacredshield","divinestrike"]
const ADVANTAGE = {"physical":"arcane","arcane":"holy","holy":"physical"}

static func school(skill: Dictionary) -> String:
	if skill.get("type") != "magic":
		return "physical"
	return "holy" if skill.id in HOLY else "arcane"

static func multiplier(skill: Dictionary,target_skills: Array) -> float:
	var attack := school(skill)
	var defense := "physical"
	for candidate in target_skills:
		if candidate.type == "magic":
			defense = school(candidate)
			break
	if ADVANTAGE[attack] == defense:
		return 1.25
	if ADVANTAGE[defense] == attack:
		return .8
	return 1.0

static func resolve(attacker: Dictionary,target: Dictionary,skill: Dictionary,roll: int,
		variance: float,terrain_bonus: int,cover: int,weather: int) -> Dictionary:
	var kind: String = skill.get("type","physical")
	var power: float = skill.get("power",1.0)
	if kind == "initiative":
		return {"damage":0,"roll":0,"crit":false,"miss":false}
	if kind == "heal":
		return {"damage":floori(attacker.mag * power + .5),"roll":0,"crit":false,"miss":false}
	var offense: int = attacker.mag if kind == "magic" else attacker.atk
	var defense: int = (target.res if kind == "magic" else target.def) + terrain_bonus
	var crit := roll == 20
	var dc := 10 + floori(defense / 2.0) + cover
	if roll == 1 or (not crit and roll + floori(offense / 2.0) + weather < dc):
		return {"damage":0,"roll":roll,"crit":false,"miss":true,"cover":cover}
	var raw := maxi(1,floori(offense * power - defense * .5 + variance * 3.0 - 1.0 + .5))
	var triangle := multiplier(skill,target.get("skills",[]))
	raw = maxi(1,floori(raw * triangle + .5))
	if crit:
		raw = ceili(raw * 1.5)
	return {"damage":raw,"roll":roll,"crit":crit,"miss":false,"cover":cover,"triangle":triangle}

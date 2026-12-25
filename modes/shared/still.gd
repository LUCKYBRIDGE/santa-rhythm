extends Node2D
## A part of the picture that is painted again only when what it shows changes. Moving, turning or scaling the node
## costs next to nothing, while painting sends every corner and letter to the graphics chip anew.

var shown: Variant = null
var paint := Callable()

## `now` lists everything the painter looks at. The painter gets this node as its canvas.
func show_as(now: Variant, painter: Callable) -> void:
	visible = true
	if shown == null or shown != now:
		shown = now
		paint = painter
		queue_redraw()

func _draw() -> void:
	if paint.is_valid():
		paint.call(self)

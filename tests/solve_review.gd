extends RefCounted

static func solve(quiz, check: Callable, retry := false) -> void:
	check.call(quiz != null and quiz.visible, "A blocking review must be visible before results")
	if quiz == null: return
	var count: int = quiz.questions.size()
	check.call(count >= 1 and count <= 3, "Every performance requires review")
	for i in range(count):
		quiz.submit()
		check.call(quiz.answers.size() == i and quiz.check_button.disabled, "No fast forward or blank answer")
		for attempt in range(2 if retry and i == 0 else 1):
			for frame in range(7): quiz._process(0.1)
			var wrong: bool = retry and i == 0 and attempt == 0
			for group in range(2):
				var expected: int = quiz.target if group == 0 else absi(quiz.target)
				for j in range(group*3,group*3+3):
					if (quiz.options[j].get_meta("answer") == expected) != wrong:
						quiz.options[j].pressed.emit()
						break
			quiz.check_button.pressed.emit()
			quiz.submit()
			check.call(quiz.demonstrating and quiz.solved != wrong and quiz.answers.size() == i, "Listen and watch before advancing")
			for frame in range(30): quiz._process(0.1)
			if wrong:
				check.call(quiz.answers.is_empty() and quiz.visible, "A wrong answer needs a correct retry")
	check.call(not quiz.visible and quiz.answers.size() == count, "Only a complete review releases the result")

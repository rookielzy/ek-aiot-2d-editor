function activateQuiz(root) {
  const questions = root.querySelectorAll("[data-answer]");

  for (const question of questions) {
    const answer = question.getAttribute("data-answer");
    const feedback = question.querySelector(".quiz-feedback");

    for (const button of question.querySelectorAll("button[data-choice]")) {
      button.addEventListener("click", () => {
        const choice = button.getAttribute("data-choice");
        for (const sibling of question.querySelectorAll("button[data-choice]")) {
          sibling.classList.remove("is-correct", "is-wrong");
        }

        if (choice === answer) {
          button.classList.add("is-correct");
          if (feedback) feedback.textContent = "对。把这个点用自己的话说一遍，会更容易记住。";
        } else {
          button.classList.add("is-wrong");
          const correct = question.querySelector(`button[data-choice="${answer}"]`);
          if (correct) correct.classList.add("is-correct");
          if (feedback) feedback.textContent = "还差一点。看绿色选项，再回到上面的对应段落。";
        }
      });
    }
  }
}

for (const quiz of document.querySelectorAll(".quiz")) {
  activateQuiz(quiz);
}

#!/bin/zsh
cd -- "${0:A:h}/app" || exit 1
python3 scripts/qa/run_qa.py smoke
qa_status=$?
printf '\n测试已结束，退出码：%s。按回车关闭。\n' "$qa_status"
read -r
exit "$qa_status"

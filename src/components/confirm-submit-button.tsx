'use client'

import { useRef, type ButtonHTMLAttributes, type MouseEvent } from 'react'
import { useDialog } from '@/components/dialog-provider'

type ConfirmSubmitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  confirmMessage: string
}

export function ConfirmSubmitButton({
  confirmMessage,
  onClick,
  ...props
}: ConfirmSubmitButtonProps) {
  const { confirm } = useDialog()
  const pending = useRef(false)
  const approvedClick = useRef(false)

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget
    if (approvedClick.current) {
      approvedClick.current = false
      onClick?.(event)
      return
    }

    event.preventDefault()
    if (pending.current) return
    pending.current = true

    void confirm({
      title: 'Conferma operazione',
      message: confirmMessage,
    }).then((confirmed) => {
      if (!confirmed) return
      if (onClick) {
        approvedClick.current = true
        button.click()
        approvedClick.current = false
      } else if (button.type === 'submit') {
        button.form?.requestSubmit(button)
      }
    }).finally(() => {
      pending.current = false
    })
  }

  return <button {...props} onClick={handleClick} />
}